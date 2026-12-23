// The display streams a small square of streets. Keep routing independent of the display
// radius so a delivery a few suburbs away can still be plotted on a low-end machine.
import { City, TILE, flags } from './roam.js'
const { hypot, floor, min, max, abs } = Math
const street = (e) => e.kind < 8 && !(e.flags & flags.tunnel)

export async function planLeg(start, stop, read) {
  const [name, x, z] = stop
  const x0 = floor(min(start.x, x) / TILE) - 1,
    x1 = floor(max(start.x, x) / TILE) + 1
  const y0 = floor(min(-start.z, -z) / TILE) - 1,
    y1 = floor(max(-start.z, -z) / TILE) + 1
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > 144) return null
  const graph = new City(),
    queue = []
  graph.scenery = false // a route needs streets only, not garden walls
  for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) queue.push([i, j])
  while (queue.length) {
    await Promise.all(
      queue.splice(0, 6).map(async ([tx, ty]) => {
        const t = await read(tx, ty)
        // Streets only: decoding every building outline in 144 tiles just to route over the
        // roads stalled the game for seconds on every replan (freeway.js already loads light).
        if (t) graph.add(tx, ty, { n: t.n, r: t.r })
      }),
    )
  }
  const from =
    graph.nearestRoad(start.x, start.z, 180, street) ?? graph.nearestRoad(start.x, start.z, 300)
  if (!from) return null
  // Connect to the far end in the direction of travel on one-way roads.
  const near = graph.nodes.get(
    from.e.flags & flags.oneway || from.s > from.e.len / 2 ? from.e.b : from.e.a,
  )
  const choices = []
  for (const node of graph.nodes.values()) {
    if (abs(node.x - x) > 340 || abs(node.z - z) > 340 || !node.edges.some(street)) continue
    choices.push({ node, d: hypot(node.x - x, node.z - z) })
  }
  choices.sort((a, b) => a.d - b.d)
  for (const { node } of choices.slice(0, 8)) {
    if (graph.inBuilding(node.x, node.z)) continue
    let entry = near
    const path = graph.route(entry, node, 14000)
    if (!path) continue
    // Straight back along the street it starts on: leave by the other end, not out to the corner and back.
    if (path[0]?.e === from.e && !(from.e.flags & flags.oneway)) {
      const { dir } = path.shift()
      entry = graph.nodes.get(dir === 1 ? from.e.b : from.e.a)
    }
    const points = [from.x, from.z]
    if (entry.key === from.e.a) {
      for (let i = from.seg; i >= 0; i--) points.push(from.e.pts[2 * i], from.e.pts[2 * i + 1])
    } else {
      for (let i = from.seg + 1; 2 * i < from.e.pts.length; i++)
        points.push(from.e.pts[2 * i], from.e.pts[2 * i + 1])
    }
    // The streets the route strings together, for turn-by-turn directions (satnav.js): where each
    // starts in `points` (the flat index of the junction it leaves from), its name and kind, whether it
    // is part of a roundabout, how many streets meet at that junction, and how many of the others a
    // car may leave by (one-way streets coming in do not count).
    const streets = [{ at: 0, name: from.e.name, kind: from.e.kind, round: !!(from.e.flags & flags.roundabout), link: !!(from.e.flags & flags.link), ways: 0, out: 0 }]
    for (const { e, dir } of path) {
      const node = graph.nodes.get(dir === 1 ? e.a : e.b), others = node ? node.edges.filter((o) => o !== e && street(o)) : []
      streets.push({
        at: points.length - 2, name: e.name, kind: e.kind, round: !!(e.flags & flags.roundabout), link: !!(e.flags & flags.link), ways: others.length + 1,
        out: others.filter((o) => !(o.flags & flags.roundabout) && !(o.flags & flags.oneway && o.b === node.key)).length,
      })
      if (dir === 1) {
        for (let i = 2; i < e.pts.length; i += 2) points.push(e.pts[i], e.pts[i + 1])
      } else {
        for (let i = e.pts.length - 4; i >= 0; i -= 2) points.push(e.pts[i], e.pts[i + 1])
      }
    }
    let metres = 0
    for (let i = 2; i < points.length; i += 2)
      metres += hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1])
    return { stop: [name, node.x, node.z], points, metres, streets }
  }
  return null
}

// Look ahead along the nearest part of the highlighted street, without jumping from a
// long straight segment to the next junction before the player reaches it.
export function guidance(car, points) {
  let best = Infinity,
    index = 2,
    x,
    z
  for (let i = 2; i < points.length; i += 2) {
    const ax = points[i - 2],
      az = points[i - 1],
      dx = points[i] - ax,
      dz = points[i + 1] - az
    const t = min(1, max(0, ((car.x - ax) * dx + (car.z - az) * dz) / (dx * dx + dz * dz || 1)))
    const px = ax + t * dx,
      pz = az + t * dz,
      d = hypot(px - car.x, pz - car.z)
    if (d < best) {
      best = d
      index = i
      x = px
      z = pz
    }
  }
  let left = best,
    ahead = best > 30 ? 0 : 42 + car.speed
  let ax = x,
    az = z
  for (let i = index; i < points.length; i += 2) {
    const dx = points[i] - x,
      dz = points[i + 1] - z,
      d = hypot(dx, dz)
    if (ahead > 0 && d > 0) {
      ax = x + dx * min(1, ahead / d)
      az = z + dz * min(1, ahead / d)
      ahead -= d
    }
    x = points[i]
    z = points[i + 1]
    left += d
  }
  return { angle: Math.atan2(ax - car.x, car.z - az) - car.h, left, distance: best, index }
}
