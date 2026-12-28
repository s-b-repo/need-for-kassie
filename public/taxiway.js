// Ways for the taxi. The sat-nav plans one stretch at a time and reads at most twelve tiles by twelve (navigation.js),
// some four kilometres; a long line runs to fourteen. planWay plans it in stretches from one main road to the next and
// joins them into one route of the shape the sat-nav, the maps and the arrow know: { stop, points, metres, streets }.
//
//   planWay(plan, from, [name, x, z], { roads })   plan(from, stop) is the host's planLeg, roads the map overview's
//   onward(city, car, route)                       the same way, but starting where the car's nose points
//   ruler(route)                                   where the route is after so many metres, and how far a point is along
//   kerbAt(city, x, z, far, on)                    where a taxi stands at a rank: { e, s, x, z, h, side, half }
//   landing(read, x, z, on)                        the kerb where a way to that place should end, and from which corner
//   land(route, landing)                           the way with its last bit to that kerb
//   pavement(kerb, along, out)                     a place beside it, for a queue, a board or a grill
//   stroll(city, r, dir, metres)                   the street a car stands in, on from there or back
import { City, TILE, along, wrap, flags as F } from './roam.js'

const { hypot, ceil, floor, max, min, abs, atan2, sin, cos, round, PI } = Math
export const SPAN = 4200 // metres east or north that one stretch may cover

// How many streets meet at a corner, and by how many of the others a car may leave it (navigation.js counts the same way).
function waysAt(node, e) {
  const others = node.edges.filter((o) => o !== e && o.kind <= 8)
  return { ways: others.length + 1, out: others.filter((o) => !(o.flags & F.roundabout) && !(o.flags & F.oneway && o.b === node.key)).length }
}

// The nearest corner of a main road (not a freeway) to where a stretch should end, so that it does not end in a yard.
function mainRoad(x, z, roads, reach = 1300) {
  let best = null, near = reach
  for (const [kind, , p] of roads) {
    if (kind < 1 || kind > 4) continue
    for (let i = 0; i < p.length; i += 2) {
      const dx = abs(p[i] - x), dz = abs(-p[i + 1] - z)
      if (dx > near || dz > near) continue
      const d = hypot(dx, dz)
      if (d < near) { near = d; best = { x: p[i], z: -p[i + 1] } }
    }
  }
  return best ?? { x, z }
}

// One route out of two that meet. Where the first ends in a side street and the second comes back out of it, both
// lose that bit: nobody drives in just to turn round.
export function join(a, b) {
  const p = a.points, q = b.points
  let cut = 0
  while (2 * cut + 4 <= min(p.length, q.length) && hypot(p[p.length - 4 - 2 * cut] - q[2 + 2 * cut], p[p.length - 3 - 2 * cut] - q[3 + 2 * cut]) < 0.6) cut++
  const points = p.slice(0, p.length - 2 * cut), base = points.length - 2
  // The second starts where the first now ends: that corner is there once.
  points.push(...q.slice(2 * cut + 2))
  const streets = (a.streets ?? []).filter((s) => s.at <= base), next = (b.streets ?? []).filter((s, i, all) => (all[i + 1]?.at ?? Infinity) > 2 * cut)
  for (const s of next) {
    const last = streets.at(-1), at = max(base, s.at - 2 * cut + base)
    if (last && s === next[0] && last.name === s.name && last.kind === s.kind) continue
    streets.push({ ...s, at })
  }
  let metres = 0
  for (let i = 2; i < points.length; i += 2) metres += hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1])
  return { stop: b.stop, points, metres, streets }
}

// The last bit of a way may have no answer: a gated suburb, a railway with no bridge inside the tiles that were read.
// Then to the nearest main road there instead, or round by a main road to one side.
async function reach(plan, at, stop, roads, alive) {
  const [name, x, z] = stop, main = mainRoad(x, z, roads, 1000), mx = (at.x + x) / 2, mz = (at.z + z) / 2, d = hypot(x - at.x, z - at.z) || 1
  const straight = (await plan(at, stop)) ?? (alive() && main.x !== x ? await plan(at, [name, main.x, main.z]) : null)
  if (straight || !alive()) return straight
  for (const side of [900, -900]) {
    const via = mainRoad(mx - ((z - at.z) / d) * side, mz + ((x - at.x) / d) * side, roads)
    const first = await plan(at, ['', via.x, via.z])
    if (!alive()) return null
    const from = first && { x: first.stop[1], z: first.stop[2] }, second = from && ((await plan(from, stop)) ?? (await plan(from, [name, main.x, main.z])))
    if (!alive()) return null
    if (second) return join(first, second)
  }
  return null
}

// The sat-nav starts at the nearest corner, and half the time that is the one behind the taxi: with fifteen people in it
// and a queue on the pavement nobody turns round in the road. Then on to the next corner and round by other streets to
// where the way can be picked up, when that is no more than `extra` metres longer. In a dead end the route stays as it was.
export function onward(city, car, route, extra = 700) {
  const rule = ruler(route), start = rule.at(14), fx = sin(car.h), fz = -cos(car.h)
  const r = (start.x - car.x) * fx + (start.z - car.z) * fz < -4 && city.nearestRoad(car.x, car.z, 20, (e) => !e.dead && e.kind <= 8)
  if (!r || r.e.flags & F.oneway) return route
  const on = cos(car.h - r.h) >= 0, corner = city.nodes.get(on ? r.e.b : r.e.a), lead = [r.x, r.z], p = r.e.pts, name = (x, z) => round(x * 2) + ',' + round(z * 2)
  if (!corner) return route
  if (on) for (let i = r.seg + 1; 2 * i < p.length; i++) lead.push(p[2 * i], p[2 * i + 1])
  else for (let i = r.seg; i >= 0; i--) lead.push(p[2 * i], p[2 * i + 1])
  let first = 0
  for (let i = 2; i < lead.length; i += 2) first += hypot(lead[i] - lead[i - 2], lead[i + 1] - lead[i - 1])
  // The corners of the way, by where they are, and how far along.
  const known = new Map(), q = route.points
  for (let i = 2, m = 0; i < q.length && m < 2500; i += 2) { m += hypot(q[i] - q[i - 2], q[i + 1] - q[i - 1]); if (hypot(q[i] - car.x, q[i + 1] - car.z) > 45) known.set(name(q[i], q[i + 1]), { i, m }) }
  // From corner to corner, nearest first, by streets and not through yards, and never through the one the taxi stands in.
  const best = { total: route.metres + extra, node: null, at: null }, far = new Map([[corner, 0]]), came = new Map(), open = [corner], shut = new Set()
  // Which way a street leaves a corner, and which way the taxi comes to it: a hairpin counts as 150 metres.
  const leaves = (e, out) => { const p = e.pts, n = p.length; return out ? atan2(p[2] - p[0], p[1] - p[3]) : atan2(p[n - 4] - p[n - 2], p[n - 1] - p[n - 3]) }
  const comes = (n) => { const c = came.get(n); return c ? leaves(c.e, !c.out) + PI : atan2(lead.at(-2) - lead.at(-4), lead.at(-3) - lead.at(-1)) }
  while (open.length) {
    let k = 0
    for (let i = 1; i < open.length; i++) if (far.get(open[i]) < far.get(open[k])) k = i
    const n = open.splice(k, 1)[0], g = far.get(n)
    if (shut.has(n)) continue
    shut.add(n)
    if (g > 1600) break
    const hit = known.get(name(n.x, n.z)), total = hit && first + g + route.metres - hit.m
    if (hit && total < best.total) Object.assign(best, { total, node: n, at: hit })
    for (const e of n.edges) {
      if (e === r.e || e.dead || e.kind > 7) continue
      const out = e.a === n.key, to = city.nodes.get(out ? e.b : e.a)
      if (!to || shut.has(to) || (e.flags & F.oneway && !out)) continue
      const d = g + e.len + (abs(wrap(leaves(e, out) - comes(n))) > 2 ? 150 : 0)
      if (d < (far.get(to) ?? Infinity)) { far.set(to, d); came.set(to, { e, out, from: n }); open.push(to) }
    }
  }
  if (!best.node) return route
  const path = []
  for (let n = best.node; came.has(n); n = came.get(n).from) path.unshift(came.get(n))
  const points = lead, streets = [{ at: 0, name: r.e.name, kind: r.e.kind, round: false, link: false, ways: 0, out: 0 }]
  for (const { e, out, from } of path) {
    streets.push({ at: points.length - 2, name: e.name, kind: e.kind, round: !!(e.flags & F.roundabout), link: !!(e.flags & F.link), ...waysAt(from, e) })
    if (out) for (let i = 2; i < e.pts.length; i += 2) points.push(e.pts[i], e.pts[i + 1])
    else for (let i = e.pts.length - 4; i >= 0; i -= 2) points.push(e.pts[i], e.pts[i + 1])
  }
  const shift = points.length - 2 - best.at.i
  const rest = route.streets.filter((s, i, all) => (all[i + 1]?.at ?? Infinity) > best.at.i)
  points.push(...q.slice(best.at.i + 2))
  for (const s of rest) streets.push({ ...s, at: max(best.at.i, s.at) + shift })
  return { ...route, points, metres: ruler({ points }).total, streets }
}

// more: stretches on top of what the distance needs. A way that cannot be found in long strides may be in shorter ones,
// which go from main road to main road.
export async function planWay(plan, from, stop, { roads = [], alive = () => true, more = 0 } = {}) {
  const [, x, z] = stop, n = max(1, ceil(max(abs(x - from.x), abs(z - from.z)) / SPAN)) + more
  let route = null, at = from
  for (let k = 1; k <= n; k++) {
    // From where the last stretch ended, not from the start: it may have ended beside the straight line.
    const share = 1 / (n - k + 1), px = at.x + (x - at.x) * share, pz = at.z + (z - at.z) * share, main = k < n && mainRoad(px, pz, roads)
    const leg = await reach(plan, at, k < n ? ['', main.x, main.z] : stop, roads, alive)
    if (!alive()) return null
    if (!leg) return more < 2 ? planWay(plan, from, stop, { roads, alive, more: more + 1 }) : null
    route = route ? join(route, leg) : leg
    at = { x: leg.stop[1], z: leg.stop[2] }
  }
  return route
}

// The street a car stands in, on from there (dir 1) or back (dir -1) for so many metres and over the corners by whichever
// street bends the least: [x, z, ...] from the car outwards. r from city.nearestRoad.
export function stroll(city, r, dir, metres) {
  const points = [r.x, r.z], head = (x0, z0, x1, z1) => atan2(x1 - x0, z0 - z1)
  let e = r.e, on = dir, left = metres, i = dir > 0 ? r.seg + 1 : r.seg
  while (left > 0) {
    const p = e.pts
    for (; i >= 0 && 2 * i < p.length && left > 0; i += on) {
      const x = points.at(-2), z = points.at(-1), d = hypot(p[2 * i] - x, p[2 * i + 1] - z), k = min(1, left / d)
      if (d < 0.01) continue
      points.push(x + (p[2 * i] - x) * k, z + (p[2 * i + 1] - z) * k)
      left -= d
    }
    if (left <= 0 || points.length < 4) break
    const node = city.nodes.get(on > 0 ? e.b : e.a), h = head(...points.slice(-4))
    let best = null, turn = 1.2
    for (const o of node?.edges ?? []) {
      if (o === e || o.dead || o.kind > 8) continue
      const out = o.a === node.key, q = o.pts, n = q.length, t = abs(wrap((out ? head(q[0], q[1], q[2], q[3]) : head(q[n - 2], q[n - 1], q[n - 4], q[n - 3])) - h))
      if (t < turn) { turn = t; best = { o, out } }
    }
    if (!best) break
    e = best.o
    on = best.out ? 1 : -1
    i = best.out ? 1 : e.pts.length / 2 - 2
  }
  return points
}
// A place on the pavement beside a kerb point k: along, metres on from it the way a taxi faces there; out, from the edge of the road.
export function pavement(k, along, out) {
  const w = k.half + out, fx = sin(k.h) * k.side, fz = -cos(k.h) * k.side
  return { x: k.x + fx * along + fz * w, z: k.z + fz * along - fx * w }
}

// Where a taxi stands at a rank: beside the nearest street with traffic both ways out of it, not on a freeway, a ramp,
// a bridge or a dead end. on: so many metres further on than the place itself, where the street is long enough.
export function kerbAt(city, x, z, far = 260, on = 0) {
  const good = (e) => e.kind >= 2 && e.kind <= 6 && !e.dead && !(e.flags & (F.bridge | F.tunnel | F.link | F.roundabout | F.unpaved)) && e.len > 45 && (city.nodes.get(e.a)?.edges.length ?? 0) > 1 && (city.nodes.get(e.b)?.edges.length ?? 0) > 1
  const r = city.nearestRoad(x, z, far, good)
  if (!r) return null
  const at = along(r.e, r.s, {}), side = r.e.flags & F.oneway || (x - at.x) * -cos(at.h) + (z - at.z) * -sin(at.h) >= 0 ? 1 : -1
  // Clear of the corners.
  const s = min(r.e.len - 14, max(14, r.s + on * side)), p = along(r.e, s, {})
  return { e: r.e, s, x: p.x, z: p.z, h: p.h, side, half: r.e.width / 2 }
}
// Where a way to a place should end: at such a kerb, coming from the corner behind it. The sat-nav goes to whichever corner
// lies nearest, and beside a freeway that is a ramp. read is the host's readStreets, so this works for streets that are
// not on the screen yet. { x, z, lead, kerb }: the corner, the street from there, and the kerb; null when there is none.
export async function landing(read, x, z, on = 0) {
  const city = new City(), tx = floor(x / TILE), ty = floor(-z / TILE), all = []
  city.scenery = false
  for (let i = tx - 1; i <= tx + 1; i++) for (let j = ty - 1; j <= ty + 1; j++) all.push([i, j])
  await Promise.all(all.map(async ([i, j]) => { const t = await read(i, j); if (t) city.add(i, j, { n: t.n, r: t.r }) }))
  const k = kerbAt(city, x, z, 260, on)
  if (!k) return null
  const { e, side } = k, p = e.pts, n = p.length / 2, lead = [], from = side > 0 ? 0 : n - 1
  for (let i = from, left = side > 0 ? k.s : e.len - k.s; left > 0 && i >= 0 && i < n; i += side) {
    const d = i === from ? 0 : hypot(p[2 * i] - p[2 * (i - side)], p[2 * i + 1] - p[2 * (i - side) + 1])
    if (d > left) break
    left -= d
    lead.push(p[2 * i], p[2 * i + 1])
  }
  lead.push(k.x, k.z)
  return { x: lead[0], z: lead[1], lead, kerb: { x: k.x, z: k.z, h: k.h, side, half: k.half }, street: { name: e.name, kind: e.kind, round: false, link: false, ...waysAt(city.nodes.get(side > 0 ? e.a : e.b), e) } }
}
// A way that comes past the kerb on the other side of the street stops there: they can cross it on foot.
export function land(route, to) {
  const { kerb, lead, street } = to, p = route.points, n = p.length, rule = ruler(route), on = rule.along(kerb.x, kerb.z, max(0, rule.total - 400))
  let points = null, { streets } = route
  if (on.off < 6) { points = [...p.slice(0, rule.index(on.at) + 2), kerb.x, kerb.z]; streets = streets.filter((s) => s.at < points.length - 2) }
  else if (hypot(p[n - 2] - to.x, p[n - 1] - to.z) < 1) { points = [...p, ...lead.slice(2)]; if (streets.at(-1).name !== street.name || streets.at(-1).link) streets = [...streets, { at: n - 2, ...street }] }
  return points ? { ...route, points, metres: ruler({ points }).total, stop: [route.stop[0], kerb.x, kerb.z], streets } : route
}
export function ruler(route) {
  const p = route.points, sum = [0]
  for (let i = 2; i < p.length; i += 2) sum.push(sum.at(-1) + hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]))
  const total = sum.at(-1)
  // The corner at or before that many metres.
  function before(m) {
    let lo = 0, hi = sum.length - 1
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (sum[mid] <= m) lo = mid; else hi = mid }
    return lo
  }
  return {
    total,
    // Between metres and the places in route.points that route.streets speaks of.
    index: (metres) => 2 * before(metres), metres: (index) => sum[index / 2],
    // The point so many metres along, and which way the route runs there.
    at(metres) {
      const m = min(total, max(0, metres)), lo = before(m), hi = min(lo + 1, sum.length - 1)
      const d = sum[hi] - sum[lo] || 1, t = (m - sum[lo]) / d, i = 2 * lo, j = 2 * hi
      return { x: p[i] + (p[j] - p[i]) * t, z: p[i + 1] + (p[j + 1] - p[i + 1]) * t, h: atan2(p[j] - p[i], p[i + 1] - p[j + 1]) }
    },
    // How far along the nearest point of the route is, looking from `near` metres on (or everywhere), and how far off it.
    along(x, z, from = 0, to = total) {
      let best = Infinity, at = from
      for (let k = 1; k < sum.length; k++) {
        if (sum[k] < from || sum[k - 1] > to) continue
        const i = 2 * k - 2, dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l2 = dx * dx + dz * dz || 1
        const t = min(1, max(0, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / l2)), d = hypot(p[i] + dx * t - x, p[i + 1] + dz * t - z)
        if (d < best) { best = d; at = sum[k - 1] + (sum[k] - sum[k - 1]) * t }
      }
      return { at, off: best }
    },
  }
}
