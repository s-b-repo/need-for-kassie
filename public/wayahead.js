// The way a road goes on: from where somebody drives, over the junctions by the smallest turn and round the
// roundabouts, as one goes who is only passing through. For a stranger who comes up from behind or is caught up with
// on the player's own road (streetracers.js): no route is looked up, so it is there at once, but it ends where the
// streets are not loaded (join it to a route from there on).
//
//   goesOn(city, { x, z, h }, metres, { back })   → { points: [x, z, ...], metres, streets: [{ at, name }], stops, end } or null
//     back     where somebody driving to this place, this way round, comes from: the points still run his way
//     at       metres along the points at which that street starts; end: { x, z, h } at the far end
//     stops    [{ at, i, h, node }] the junctions on the way: point i, come to at heading h (not with back)
//   cut(way, stop)                                the same way as far as one of its stops
//   streetsOf(legs)                               the same list for legs of navigation.js planLeg joined to one line
//   nameAt(streets, s)                            the name of the street at s metres, or the last one with a name before it
import { flags as F, wrap } from './roam.js'

const { cos, atan2, abs, hypot, min, max } = Math
const REACH = 18 // metres: further from a road than this, he is not on one
const TURN = 1.9 // radians; a sharper corner than this is not the road going on
export const fit = (e) => e.kind < 8 && !(e.flags & F.tunnel)

// The heading of edge e as it is left (from) or come to (to) a node, going d: over some metres, not the first kink.
function heading(e, d, leaving) {
  const p = e.pts, n = p.length / 2, near = (d > 0) === leaving
  let i = near ? 0 : n - 1
  const step = near ? 1 : -1, x = p[2 * i], z = p[2 * i + 1]
  do i += step
  while (i > 0 && i < n - 1 && hypot(p[2 * i] - x, p[2 * i + 1] - z) < 8)
  const dx = p[2 * i] - x, dz = p[2 * i + 1] - z
  return leaving ? atan2(dx, -dz) : atan2(-dx, dz)
}

export function goesOn(city, from, metres, { back = false, roads = fit } = {}) {
  const r = city.roadAlong(from.x, from.z, from.h, REACH, roads)
  if (!r || abs(cos(r.h - from.h)) < 0.7) return null
  // Backwards the streets are walked against his way, so a one-way counts from its far end.
  const may = (e, d) => !(e.flags & F.oneway) || (back ? d < 0 : d > 0)
  let e = r.e, d = (cos(r.h - from.h) > 0) !== back ? 1 : -1
  if (!may(e, d)) return null
  const points = [r.x, r.z], streets = [{ at: 0, name: e.name ?? '' }], stops = [], seen = new Set([e])
  let len = 0
  const push = (x, z) => {
    const step = hypot(x - points.at(-2), z - points.at(-1))
    if (step < 0.05) return
    len += step
    points.push(x, z)
  }
  // Along e from s to its end, never only part of the way: a route planned on from there starts at a junction. True
  // when that is far enough.
  const along = (s) => {
    const n = e.pts.length / 2
    for (let k = 0; k < n; k++) {
      const i = d > 0 ? k : n - 1 - k
      if (d > 0 ? e.cum[i] > s : e.cum[i] < s) push(e.pts[2 * i], e.pts[2 * i + 1])
    }
    return len >= metres
  }
  const over = (o, node) => (o.a === node.key ? 1 : -1)
  // Out of a node by the smallest turn from h; a street of the same name and of the same size goes first.
  const next = (node, h, ring = false) => {
    let best = null
    for (const o of node.edges) {
      const way = over(o, node)
      if (seen.has(o) || o.a === o.b || !roads(o) || !may(o, way) || (ring && o.flags & F.roundabout)) continue
      const turn = abs(wrap(heading(o, way, true) - h))
      const cost = turn + (o.name && o.name === e.name ? 0 : 0.35) + 0.08 * abs(o.kind - e.kind) + (o.flags & F.link ? 0.4 : 0)
      if (turn < TURN && (!best || cost < best.cost)) best = { o, way, cost }
    }
    return best
  }
  let done = along(r.s)
  while (!done) {
    const node = city.nodes.get(d > 0 ? e.b : e.a)
    if (!node) break
    const h = heading(e, d, false)
    stops.push({ at: len, i: points.length / 2 - 1, h, node })
    let to = next(node, h)
    // A roundabout: once round it to the exit that carries on straightest, not the first one on the left.
    if (to && to.o.flags & F.roundabout && !(e.flags & F.roundabout)) {
      const ring = []
      let o = to.o, way = to.way, exit = null
      while (o && !ring.some((x) => x.o === o) && ring.length < 24) {
        ring.push({ o, way })
        const at = city.nodes.get(way > 0 ? o.b : o.a)
        if (!at) break
        if (at !== node) { const out = next(at, h, true); if (out && (!exit || out.cost < exit.cost)) exit = { ...out, after: ring.length } }
        const on = at.edges.find((q) => q !== o && q.flags & F.roundabout && may(q, over(q, at)))
        way = on ? over(on, at) : 0
        o = on
      }
      if (exit) {
        for (const q of ring.slice(0, exit.after)) { e = q.o; d = q.way; seen.add(e); if (along(d > 0 ? 0 : e.len)) break }
        to = len >= metres ? null : exit
      }
    }
    if (!to) break
    if ((to.o.name ?? '') !== streets.at(-1).name) streets.push({ at: len, name: to.o.name ?? '' })
    e = to.o
    d = to.way
    seen.add(e)
    done = along(d > 0 ? 0 : e.len)
  }
  if (points.length < 4) return null
  const n = points.length, end = { x: points[n - 2], z: points[n - 1], h: atan2(points[n - 2] - points[n - 4], points[n - 3] - points[n - 1]) }
  if (!back) return { points, metres: len, streets, stops, end }
  // Turned round, so that it runs his way.
  const turned = []
  for (let i = n - 2; i >= 0; i -= 2) turned.push(points[i], points[i + 1])
  const names = streets.map((s, i) => ({ at: max(0, len - (streets[i + 1]?.at ?? len)), name: s.name })).reverse()
  return { points: turned, metres: len, streets: names, end: { x: r.x, z: r.z, h: atan2(turned.at(-2) - turned.at(-4), turned.at(-3) - turned.at(-1)) } }
}

export function cut(way, stop) {
  const points = way.points.slice(0, 2 * stop.i + 2)
  return { points, metres: stop.at, streets: way.streets.filter((s) => s.at < stop.at), stops: way.stops.filter((s) => s.at < stop.at), end: { x: points.at(-2), z: points.at(-1), h: stop.h } }
}

export function streetsOf(legs) {
  const out = []
  let from = 0
  for (const leg of legs) {
    if (leg.end) { for (const s of leg.streets) out.push({ at: from + s.at, name: s.name }) } else {
      // navigation.js gives the index of the point a street starts at.
      const cum = [0], p = leg.points
      for (let i = 2; i < p.length; i += 2) cum.push(cum.at(-1) + hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]))
      for (const s of leg.streets ?? []) out.push({ at: from + cum[min(cum.length - 1, s.at >> 1)], name: s.name ?? '' })
    }
    from += leg.metres
  }
  return out
}
export function nameAt(streets, s) {
  let name = ''
  for (const x of streets) { if (x.at > s) break; if (x.name) name = x.name }
  return name
}
