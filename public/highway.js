// The furniture of the freeways: a concrete barrier down the median with lighting masts on it,
// guardrail along embankments, delineator posts and the odd emergency phone on the verge, and the
// overhead gantries before each exit of the N1 and N14, their boards painted with the place names
// the map gives (public/map/n1.json and n14.json, made by tools/n1_research.py).
//
// The models come from public/assets/highway-props (tools/highway_assets.py). Until that file has
// arrived, and under Node, plain boxes stand in for them.
//
//   const highway = createHighway({ scene, low, proj, stamp })
//   highway.add(tile, city)          when a tile's streets are ready
//   highway.remove(tile)             when the tile leaves
//   highway.update({ x, z, night })  every frame: draws what is near (x, z); night 0..1 lights the lamps
//   highway.owns(e)                  true for a street whose lamps and furniture this module draws:
//                                    world.js leaves its own street lamps off those
//   highway.walls(x, z, reach)       barrier and guardrail pieces near (x, z): [{ ax, az, bx, bz, y, top, r }]
//   highway.blocks(x, z, reach)      masts, gantry legs, posts: [{ x, y, z, r }]
//   highway.counts                   how many of each stand in the loaded tiles
//   highway.dispose()
//
// Everything is placed from the map alone, so a road always carries the same things. Nothing is
// random at run time.
//
// Space: x east, y up, z south, metres. A way with heading h travels along (sin h, -cos h); its
// right, where the median is on a South African freeway, is (cos h, sin h).
import * as THREE from './three.module.min.js'
import { along, flags as F, TILE } from './roam.js'
import { streetPack } from './streetPack.js'
import { lampPower } from './powermap.js'

const { floor, min, max, abs, hypot, sqrt, PI, sin, cos, atan2, round } = Math

export const KINDS = ['median', 'guardrail', 'mast', 'lamp', 'gantry', 'delineator', 'sos']
// How far from the player each kind is drawn, and how many copies at most.
export const PROPS = {
  median: { reach: 700, cap: 900, shadow: false },
  guardrail: { reach: 450, cap: 500, shadow: false },
  mast: { reach: 1500, cap: 160, shadow: true },
  lamp: { reach: 1200, cap: 120, shadow: true },
  gantry: { reach: 1800, cap: 24, shadow: true },
  delineator: { reach: 350, cap: 140, shadow: false },
  sos: { reach: 600, cap: 12, shadow: false },
}
export const RUN = 4 // metres in one barrier or guardrail piece (tools/highway_assets.py LENGTH)
export const SPACING = { mast: 48, lamp: 52, delineator: 50 }
// The freeway files whose gantries are put up (public/map/<name>.json, tools/n1_research.py --ref).
export const FREEWAYS = ['n1', 'n14']
const MAST_ARM = 2.55, LAMP_ARM = 1.95 // how far the lamp heads reach from the pole
const SPAN = 20 // the gantry model's span between its legs
const BOARD = { y0: 5.3, y1: 8.0, out: 0.66 } // the boards' bottom and top, and how far in front of the truss
const AXIS = [0.6, 0.8] // which of two carriageways builds their shared median

// Freeway carriageways: no slip roads (they keep world.js's ordinary lamps) and nothing in tunnels.
export const motorway = (e) => e.kind === 0 && !(e.flags & (F.link | F.tunnel))
// Which freeways are lit. OpenStreetMap rarely says; the urban freeways of Gauteng are lit and are
// three lanes a side or more, the rural ones are two lanes and dark.
export const lit = (e) => !!(e.flags & F.lit) || e.lanes >= 3

function hash(...values) {
  let h = 2166136261
  for (const v of values) {
    h ^= floor(v) | 0
    h = Math.imul(h, 16777619)
  }
  h ^= h >>> 13
  h = Math.imul(h, 0x5bd1e995)
  return (h ^ (h >>> 15)) >>> 0
}

// The carriageway on the right of e (across the median), seen from the point p of e (an along()).
function partnerAt(city, e, p) {
  const c = cos(p.h), n = sin(p.h), w = e.width / 2
  const r = city.nearestRoad(p.x + c * (w + 7), p.z + n * (w + 7), 35, (o) => o !== e && motorway(o))
  if (!r) return null
  // Travelling the other way, and on the right.
  if (sin(p.h) * sin(r.h) + cos(p.h) * cos(r.h) > -0.8) return null
  // On its own deck, higher or lower: each has its own parapet, and nothing stands between them.
  if (abs(r.y - city.roadY(e, p.i, p.t, p.x, p.z)) > 1.5) return null
  const across = (r.x - p.x) * c + (r.z - p.z) * n
  const gap = across - w - r.e.width / 2
  // Mapped widths are estimates (lanes x 3.5 m), so on a narrow median the two carriageways can
  // touch or overlap: the barrier then stands on the line halfway between their inner edges.
  if (across <= 4 || gap < -8 || gap > 30) return null
  // Of the two, the one heading more along AXIS builds the barrier and the masts.
  const mine = sin(p.h) * AXIS[0] - cos(p.h) * AXIS[1], theirs = sin(r.h) * AXIS[0] - cos(r.h) * AXIS[1]
  return { e: r.e, gap, owner: mine > theirs }
}

// Whether a piece of guardrail (a plan() wall with its way e and end heights ay, by) stands in a lane of
// another street at its own level.
export function inLane(city, { e: own, ax, ay, az, bx, by, bz }) {
  for (const t of [0, 0.5, 1]) {
    const x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ay + (by - ay) * t
    const cx = floor(x / 25), cz = floor(z / 25)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const { e, i: k } of city.cell?.(cx + i, cz + j)?.roads ?? []) {
          if (e === own || e.kind >= 10 || e.flags & F.tunnel) continue
          const q = e.pts, px = q[2 * k], pz = q[2 * k + 1], dx = q[2 * k + 2] - px, dz = q[2 * k + 3] - pz, l2 = dx * dx + dz * dz
          const s = l2 ? ((x - px) * dx + (z - pz) * dz) / l2 : -1
          if (s < 0 || s > 1 || hypot(x - px - dx * s, z - pz - dz * s) > e.width / 2 + 0.3) continue
          if (abs(city.roadY(e, k, s, x, z) - y) < 1.5) return true
        }
  }
  return false
}

// Column-major 4 x 4: x along (ax, ay, az) at full length, y straight up, z level and square to x.
// A run piece stays upright on a slope and its ends meet the next piece's.
function runMatrix(ax, ay, az, bx, by, bz) {
  const X = [(bx - ax) / RUN, (by - ay) / RUN, (bz - az) / RUN]
  const l = hypot(X[0], X[2]) || 1
  return [X[0], X[1], X[2], 0, 0, 1, 0, 0, -X[2] / l, 0, X[0] / l, 0, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 1]
}
// Upright at (x, y, z), its front (+z) turned towards (dx, dz), x stretched by sx.
const stand = (x, y, z, dx, dz, sx = 1) => [dz * sx, 0, -dx * sx, 0, 0, 1, 0, 0, dx, 0, dz, 0, x, y, z, 1]

// ---- where things go ---------------------------------------------------------------------------
// plan() reads one tile's freeways and returns what stands along them:
//   { items: { kind: [{ prop, x, y, z, m }] }, walls: [...], blocks: [...], pools: [{ x, y, z }],
//     boards: [{ gantry, at: { x, y, z }, h, width, board }] }
// gantries: from n1.json and n14.json, already in game space: [{ x, z, h, exit, side, before, boards }].
export function plan(tile, city, { low = false, gantries = [] } = {}) {
  const items = Object.fromEntries(KINDS.map((k) => [k, []]))
  const walls = [], blocks = [], pools = [], boards = []
  const out = { items, walls, blocks, pools, boards }
  const add = (prop, m) => {
    const item = { prop, x: m[12], y: m[13], z: m[14], m }
    items[prop].push(item)
    return item
  }
  const roadY = (e, p, x, z) => city.roadY(e, p.i, p.t, x, z) + 0.03
  const guarded = new Map() // edge -> Set of run stations that already have guardrail

  const rail = (e, s, cur) => {
    let set = guarded.get(e)
    if (!set) guarded.set(e, (set = new Set()))
    const k = floor(s / RUN)
    if (set.has(k) || k < 0 || (k + 1) * RUN > e.len) return
    set.add(k)
    const off = e.width / 2 + 0.6
    const a = along(e, k * RUN, cur), ax = a.x - cos(a.h) * off, az = a.z - sin(a.h) * off, ay = roadY(e, a, ax, az)
    const b = along(e, k * RUN + RUN, cur), bx = b.x - cos(b.h) * off, bz = b.z - sin(b.h) * off, by = roadY(e, b, bx, bz)
    // Open where a slip road leaves or joins: a rail there would stand across its lane.
    const wall = { ax, az, bx, bz, y: min(ay, by), top: 0.76, r: 0.12, e, ay, by }
    if (inLane(city, wall)) return
    wall.item = add('guardrail', runMatrix(ax, ay, az, bx, by, bz))
    walls.push(wall)
  }

  for (const e of tile.edges) {
    if (!motorway(e) || e.len < RUN) continue
    const oneway = !!(e.flags & F.oneway), w = e.width / 2, cur = {}, cur2 = {}
    const bridge = !!(e.flags & F.bridge)
    // The median: sampled every 12 m, a barrier piece every 4 m.
    let partner = null, sampled = -1e9
    const sides = []
    for (let s = 0; s + 1 <= e.len; s += RUN) {
      const s1 = min(e.len, s + RUN)
      const a = along(e, s, cur)
      if (oneway && s - sampled >= 12) {
        partner = partnerAt(city, e, along(e, s + (s1 - s) / 2, cur2))
        sampled = s
      }
      sides.push(partner)
      if (!partner || !partner.owner || s1 - s < RUN * 0.5) continue
      const mid = w + partner.gap / 2
      const ax = a.x + cos(a.h) * mid, az = a.z + sin(a.h) * mid, ay = roadY(e, a, ax, az)
      const b = along(e, s1, cur), bx = b.x + cos(b.h) * mid, bz = b.z + sin(b.h) * mid, by = roadY(e, b, bx, bz)
      // The last piece of a way is squeezed to end where the way ends.
      add('median', runMatrix(ax, ay, az, bx, by, bz))
      walls.push({ ax, az, bx, bz, y: min(ay, by), top: 0.9, r: 0.4 })
    }
    const sideAt = (s) => sides[min(sides.length - 1, max(0, floor(s / RUN)))]

    // Guardrail along the left verge where the road stands up on an embankment.
    if (e.lift && !bridge)
      for (let s = 0; s + RUN <= e.len; s += RUN) {
        const p = along(e, s + RUN / 2, cur)
        if (p.lift > 1) rail(e, s, cur)
      }

    // Lights: masts on the median, or a lamp on the verge where there is no median beside.
    if (lit(e)) {
      for (let s = 20 + (round(e.pts[0] + e.pts[1]) % 7); s < e.len - 6; s += SPACING.mast) {
        const side = sideAt(s), p = along(e, s, cur), c = cos(p.h), n = sin(p.h)
        if (side) {
          if (!side.owner) continue
          const mid = w + side.gap / 2, x = p.x + c * mid, z = p.z + n * mid, y = roadY(e, p, x, z)
          add('mast', stand(x, y, z, c, n))
          blocks.push({ x, y, z, r: 0.25 })
          pools.push({ x: x - c * MAST_ARM, y, z: z - n * MAST_ARM }, { x: x + c * MAST_ARM, y, z: z + n * MAST_ARM })
        } else if (!oneway || !e.lift || p.lift < 0.5) {
          const off = w + 2.4, x = p.x - c * off, z = p.z - n * off, y = roadY(e, p, x, z)
          if (city.inBuilding?.(x, z)) continue
          add('lamp', stand(x, y, z, c, n))
          blocks.push({ x, y, z, r: 0.3 })
          pools.push({ x: x + c * LAMP_ARM, y, z: z + n * LAMP_ARM })
        }
      }
    }

    // Delineators on the verge, and an emergency phone about every 2 km instead of one of them.
    if (!bridge && !low)
      for (let s = 25; s < e.len - 5; s += SPACING.delineator) {
        const p = along(e, s, cur)
        if (p.lift > 1) continue
        const c = cos(p.h), n = sin(p.h), fx = n, fz = -c
        const off = w + 1.1, x = p.x - c * off, z = p.z - n * off
        if (city.inBuilding?.(x, z)) continue
        const y = roadY(e, p, x, z)
        if (hash(x / 50, z / 50, 7) % 40 === 0) {
          add('sos', stand(x - c * 0.6, y, z - n * 0.6, c, n))
          blocks.push({ x: x - c * 0.6, y, z: z - n * 0.6, r: 0.35 })
          continue
        }
        add('delineator', stand(x, y, z, -fx, -fz))
        // With no median beside, the far edge has posts too.
        if (!sideAt(s) && oneway) {
          const x2 = p.x + c * off, z2 = p.z + n * off
          if (!city.inBuilding?.(x2, z2)) add('delineator', stand(x2, roadY(e, p, x2, z2), z2, -fx, -fz))
        }
      }
  }

  // Gantries: on the carriageway nearest to where the freeway file puts them, travelling their way.
  const x0 = tile.tx * TILE, z0 = -(tile.ty + 1) * TILE
  for (const g of gantries) {
    if (g.x < x0 || g.x >= x0 + TILE || g.z < z0 || g.z >= z0 + TILE) continue
    let best = null, bd = 40
    for (const e of tile.edges) {
      if (!motorway(e)) continue
      const p = e.pts
      for (let i = 0; i + 3 < p.length; i += 2) {
        const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz
        if (!l2) continue
        const h = atan2(dx, -dz)
        if (cos(h - g.h) < 0.7) continue
        const t = max(0, min(1, ((g.x - ax) * dx + (g.z - az) * dz) / l2))
        const d = hypot(g.x - ax - dx * t, g.z - az - dz * t)
        if (d < bd) bd = d, best = { e, s: e.cum[i / 2] + sqrt(l2) * t }
      }
    }
    if (!best) continue
    const { e, s } = best, cur = {}
    const p = along(e, s, {}), c = cos(p.h), n = sin(p.h), w = e.width / 2
    const side = partnerAt(city, e, p)
    const left = w + 1.6, right = w + (side ? max(-0.5, min(1.6, side.gap / 2)) : 1.6)
    const span = left + right, shift = (right - left) / 2
    const x = p.x + c * shift, z = p.z + n * shift, y = roadY(e, p, p.x, p.z)
    // Its boards face the traffic: front (+z) towards (-sin h, cos h), x to the right.
    const gantry = add('gantry', stand(x, y, z, -n, c, span / SPAN))
    Object.assign(gantry, { exit: g.exit, side: g.side })
    for (const k of [-1, 1]) blocks.push({ x: x + c * k * span / 2, y, z: z + n * k * span / 2, r: 0.6 })
    // Guardrail in front of the leg on the verge.
    for (let k = -6; k <= 0; k++) rail(e, s + k * RUN, cur)
    // Boards: the exit on the left (exits leave to the left), the road ahead on the right.
    const width = min(8.4, span * 0.44)
    g.boards.forEach((board, i) => {
      const u = (i === 0 ? -1 : 1) * (span / 2 - 0.9 - width / 2) + shift
      boards.push({ gantry, board, h: p.h, width, at: { x: p.x + c * u - n * BOARD.out, y: y + (BOARD.y0 + BOARD.y1) / 2, z: p.z + n * u + c * BOARD.out } })
    })
  }
  return out
}

// ---- drawing -----------------------------------------------------------------------------------
// Stand-ins in the vertex format of the pack (position, normal, 'paint' = the colour's square root).
function shape(name, parts) {
  const position = [], normal = [], paint = []
  for (const [g, colour, glow] of parts) {
    const flat = g.index ? g.toNonIndexed() : g, p = flat.attributes.position, nn = flat.attributes.normal
    for (let i = 0; i < p.count; i++) {
      position.push(p.getX(i), p.getY(i), p.getZ(i))
      normal.push(nn.getX(i), nn.getY(i), nn.getZ(i))
      paint.push(round(sqrt(colour[0]) * 255), round(sqrt(colour[1]) * 255), round(sqrt(colour[2]) * 255), glow ? round((5 / 7) * 255) : 0)
    }
    if (flat !== g) flat.dispose()
    g.dispose()
  }
  const geometry = new THREE.BufferGeometry()
  geometry.name = name
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geometry.setAttribute('paint', new THREE.BufferAttribute(new Uint8Array(paint), 4, true))
  return geometry
}
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)
const GREY = [0.3, 0.29, 0.27], GALV = [0.25, 0.27, 0.28], LAMP = [1, 0.86, 0.62]
const STANDIN = {
  median: () => shape('median', [[box(RUN, 0.9, 0.5, 0, 0.45), GREY]]),
  guardrail: () => shape('guardrail', [[box(RUN, 0.31, 0.1, 0, 0.6, 0), GALV], [box(0.1, 0.74, 0.15, -1, 0.37, -0.2), GALV], [box(0.1, 0.74, 0.15, 1, 0.37, -0.2), GALV]]),
  mast: () => shape('mast', [[box(0.2, 13.2, 0.2, 0, 7.5), GALV], [box(0.2, 0.1, 5.4, 0, 14.1), GALV], [box(0.25, 0.02, 0.6, 0, 14.0, MAST_ARM), LAMP, true], [box(0.25, 0.02, 0.6, 0, 14.0, -MAST_ARM), LAMP, true]]),
  lamp: () => shape('lamp', [[box(0.2, 12, 0.2, 0, 6), GALV], [box(0.2, 0.1, 2.3, 0, 12.2, 1.1), GALV], [box(0.25, 0.02, 0.6, 0, 12.1, LAMP_ARM), LAMP, true]]),
  gantry: () => shape('gantry', [[box(0.45, 8, 0.45, -SPAN / 2, 4), GALV], [box(0.45, 8, 0.45, SPAN / 2, 4), GALV], [box(SPAN, 1.2, 0.9, 0, 7.2), GALV]]),
  delineator: () => shape('delineator', [[box(0.1, 1, 0.06, 0, 0.5), [0.8, 0.8, 0.8]], [box(0.05, 0.11, 0.01, 0, 0.78, 0.035), [1, 0.1, 0.05], true]]),
  sos: () => shape('sos', [[box(0.1, 1, 0.1, 0, 0.5), GALV], [box(0.5, 0.7, 0.3, 0, 1.45), [0.9, 0.36, 0.03]]]),
}
// Two draws for each kind: the body, shaded, and its lamps and reflectors (faces of kind 5 and
// up in the pack), which glow by themselves.
function split(geometry) {
  const paint = geometry.attributes.paint, index = geometry.index ? geometry.index.array : null
  const count = index ? index.length : geometry.attributes.position.count
  const body = [], glow = []
  for (let i = 0; i < count; i += 3) {
    const a = index ? index[i] : i
    ;(paint.array[4 * a + 3] >= 128 ? glow : body).push(...(index ? [index[i], index[i + 1], index[i + 2]] : [i, i + 1, i + 2]))
  }
  const colour = new Float32Array(paint.count * 3)
  for (let i = 0; i < paint.count; i++) for (let k = 0; k < 3; k++) colour[3 * i + k] = (paint.array[4 * i + k] / 255) ** 2
  const make = (list) => {
    if (!list.length) return null
    const g = new THREE.BufferGeometry()
    g.name = geometry.name
    g.setAttribute('position', geometry.attributes.position)
    g.setAttribute('normal', geometry.attributes.normal)
    g.setAttribute('color', new THREE.BufferAttribute(colour, 3))
    g.setIndex(list)
    return g
  }
  return [make(body), make(glow)]
}

// ---- the signs on the gantries -----------------------------------------------------------------
// South African freeway direction signs: white on blue, route numbers in white-edged panels.
// Text is the map's (OpenStreetMap destination tags); no logo or business name is drawn.
const SIGN_BLUE = '#1b4b9b', PX = 80
function drawBoard(board, width) {
  const canvas = document.createElement('canvas')
  const W = (canvas.width = round(width * PX)), H = (canvas.height = round((BOARD.y1 - BOARD.y0) * PX))
  const g = canvas.getContext('2d')
  const r = 0.12 * PX
  g.fillStyle = SIGN_BLUE
  g.beginPath()
  g.roundRect(0, 0, W, H, r)
  g.fill()
  g.strokeStyle = '#f4f4f0'
  g.lineWidth = 0.06 * PX
  g.beginPath()
  g.roundRect(0.08 * PX, 0.08 * PX, W - 0.16 * PX, H - 0.16 * PX, r * 0.7)
  g.stroke()
  g.fillStyle = '#f4f4f0'
  g.textBaseline = 'middle'
  const font = (m) => `700 ${round(m * PX)}px "Barlow Condensed", "Arial Narrow", "Liberation Sans Narrow", sans-serif`
  const fit = (text, size, room) => {
    g.font = font(size)
    const w = g.measureText(text).width
    if (w > room) g.font = font((size * room) / w)
  }
  let x = 0.4 * PX
  // Route numbers.
  const top = 0.32 * PX, routeH = 0.62 * PX
  for (const ref of board.routes ?? []) {
    g.font = font(0.48)
    const w = g.measureText(ref).width + 0.3 * PX
    g.lineWidth = 0.05 * PX
    g.strokeRect(x, top, w, routeH)
    g.fillText(ref, x + 0.15 * PX, top + routeH / 2 + 0.02 * PX)
    x += w + 0.2 * PX
  }
  // The exit number in a white tab at the top right.
  if (board.kind === 'exit' && board.exit) {
    g.font = font(0.44)
    const label = 'EXIT ' + board.exit, w = g.measureText(label).width + 0.3 * PX
    g.fillRect(W - w - 0.3 * PX, top, w, routeH)
    g.fillStyle = SIGN_BLUE
    g.fillText(label, W - w - 0.15 * PX, top + routeH / 2 + 0.02 * PX)
    g.fillStyle = '#f4f4f0'
  }
  // Destinations, one to a line.
  const lines = (board.to ?? []).slice(0, 2)
  const room = W - 0.8 * PX - (board.distance || board.kind === 'through' || board.kind === 'exit' ? 1.6 * PX : 0)
  lines.forEach((t, i) => {
    fit(t, 0.56, room)
    g.fillText(t, 0.4 * PX, H * (lines.length > 1 ? 0.52 + i * 0.27 : 0.62))
  })
  // A distance, or an arrow: up and to the left for the exit, straight up for the road ahead.
  const ax = W - 0.95 * PX, ay = H * 0.66
  if (board.distance) {
    fit(board.distance, 0.5, 1.5 * PX)
    g.textAlign = 'right'
    g.fillText(board.distance, W - 0.35 * PX, ay)
    g.textAlign = 'left'
  } else {
    g.save()
    g.translate(ax, ay)
    g.rotate(board.kind === 'exit' ? -PI / 4 : 0)
    g.beginPath()
    const s = 0.5 * PX
    g.moveTo(0, -s)
    g.lineTo(s * 0.55, -s * 0.35)
    g.lineTo(s * 0.18, -s * 0.35)
    g.lineTo(s * 0.18, s * 0.7)
    g.lineTo(-s * 0.18, s * 0.7)
    g.lineTo(-s * 0.18, -s * 0.35)
    g.lineTo(-s * 0.55, -s * 0.35)
    g.closePath()
    g.fill()
    g.restore()
  }
  return canvas
}

export function createHighway({ scene = null, low = false, proj = null, n1 = null, stamp = '', base, load = typeof document !== 'undefined' } = {}) {
  const group = new THREE.Group()
  group.name = 'highway'
  scene?.add(group)
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 })
  const glowMaterial = lampPower(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }))
  const slots = {}
  const reachOf = (k) => PROPS[k].reach * (low ? 0.55 : 1)
  const capOf = (k) => (low ? PROPS[k].cap >> 1 : PROPS[k].cap)
  function dress(name, geometry) {
    const old = slots[name]
    const [body, glow] = split(geometry)
    geometry.dispose()
    const meshes = [body && new THREE.InstancedMesh(body, material, capOf(name)), glow && new THREE.InstancedMesh(glow, glowMaterial, capOf(name))].filter(Boolean)
    for (const m of meshes) {
      m.name = 'highway-' + name
      m.frustumCulled = false
      m.matrixAutoUpdate = false
      m.count = 0
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.castShadow = !low && PROPS[name].shadow && m.material === material
      m.receiveShadow = m.material === material && !PROPS[name].shadow
      group.add(m)
    }
    if (old) for (const m of old.meshes) { group.remove(m); m.geometry.dispose() }
    slots[name] = { meshes }
  }
  for (const name of KINDS) dress(name, STANDIN[name]())
  // Light falling on the road under each lamp, seen at night: smooth Gaussian sodium falloff
  // (replaces the faceted 20-segment linear circle with 2 triangles + zero polygon banding).
  const poolTex = (() => {
    const sz = 64, data = new Uint8Array(sz * sz * 4)
    for (let y = 0; y < sz; y++) {
      for (let x = 0; x < sz; x++) {
        const u = ((x + 0.5) / sz) * 2 - 1, v = ((y + 0.5) / sz) * 2 - 1
        const r2 = u * u + v * v, r = Math.sqrt(r2)
        const fall = r >= 1 ? 0 : Math.exp(-r2 * 4.2) * (1 - r * r)
        const core = Math.exp(-r2 * 10)
        const o = (y * sz + x) * 4
        data[o] = Math.min(255, Math.round(255 * (0.64 + 0.36 * core)))
        data[o + 1] = Math.min(255, Math.round(255 * (0.47 + 0.42 * core)))
        data[o + 2] = Math.min(255, Math.round(255 * (0.24 + 0.46 * core)))
        data[o + 3] = Math.min(255, Math.round(255 * fall))
      }
    }
    const t = new THREE.DataTexture(data, sz, sz)
    t.magFilter = t.minFilter = THREE.LinearFilter
    t.needsUpdate = true
    return t
  })()
  const poolGeo = new THREE.PlaneGeometry(2.3, 2.3).rotateX(-PI / 2)
  // lampPower() multiplies vColor.rgb in the vertex shader, so keep white vertex colors active.
  poolGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(poolGeo.attributes.position.count * 3).fill(1), 3))
  const poolMaterial = lampPower(new THREE.MeshBasicMaterial({ map: poolTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))
  const POOLS = low ? 120 : 260
  const poolMesh = new THREE.InstancedMesh(poolGeo, poolMaterial, POOLS)
  Object.assign(poolMesh, { name: 'highway-pools', frustumCulled: false, matrixAutoUpdate: false, count: 0 })
  group.add(poolMesh)

  const tiles = new Map() // tile -> { plan, boards: [Mesh] }
  let gantries = [], gone = false, stale = true, lastX = 1e9, lastZ = 1e9, lastNight = NaN, lastPools = -1
  const boardMaterials = new Set()
  const shown = Object.fromEntries(KINDS.map((k) => [k, 0]))
  const prevShown = Object.fromEntries(KINDS.map((k) => [k, -1]))
  const poolArrInit = poolMesh.instanceMatrix.array
  for (let i = 0; i < POOLS; i++) {
    const o = i * 16
    poolArrInit[o] = 9; poolArrInit[o + 5] = 1; poolArrInit[o + 10] = 9; poolArrInit[o + 15] = 1
  }

  // One list of gantries from every freeway file, in game space.
  const sets = new Map()
  function setGantries(name, data) {
    if (!proj || !data?.gantries) return
    sets.set(name, data.gantries.map((g) => {
      const [x, z] = proj.world(g.at[0], g.at[1])
      return { ...g, road: name, x, z, h: (g.bearing * PI) / 180 }
    }))
    gantries = [...sets.values()].flat()
  }
  if (n1) setGantries('n1', n1)

  function boardsFor(entry) {
    if (typeof document === 'undefined') return
    for (const b of entry.plan.boards) {
      const texture = new THREE.CanvasTexture(drawBoard(b.board, b.width))
      texture.colorSpace = THREE.SRGBColorSpace
      texture.anisotropy = 4
      const face = new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.6 })
      const back = new THREE.MeshStandardMaterial({ color: 0x6d7173, roughness: 0.7, metalness: 0.3 })
      // BoxGeometry faces: +x, -x, +y, -y, +z (the face), -z (the back).
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.width, BOARD.y1 - BOARD.y0, 0.08), [back, back, back, back, face, back])
      mesh.position.set(b.at.x, b.at.y, b.at.z)
      mesh.rotation.y = -b.h // its face (+z) towards the oncoming traffic, (-sin h, cos h)
      mesh.castShadow = !low
      mesh.name = 'highway-board'
      group.add(mesh)
      entry.boards.push(mesh)
      boardMaterials.add(face)
      lastNight = NaN
    }
  }
  // Walls and posts filed by 25 m cell, so a car asks about the few near it and not every piece
  // of barrier in the loaded tiles.
  const GRID = 25, grid = new Map()
  const cellKey = (cx, cz) => (cx + 1048576) * 2097152 + (cz + 1048576)
  function file(entry, on) {
    const each = (list, box) => {
      for (const item of list) {
        const [x0, z0, x1, z1] = box(item)
        for (let cx = floor(x0 / GRID); cx <= floor(x1 / GRID); cx++)
          for (let cz = floor(z0 / GRID); cz <= floor(z1 / GRID); cz++) {
            const k = cellKey(cx, cz)
            if (on) {
              let c = grid.get(k)
              if (!c) grid.set(k, (c = { walls: [], blocks: [] }))
              c[list === entry.plan.walls ? 'walls' : 'blocks'].push(item)
            } else {
              const c = grid.get(k)
              if (!c) continue
              c.walls = c.walls.filter((w) => w !== item)
              c.blocks = c.blocks.filter((b) => b !== item)
              if (!c.walls.length && !c.blocks.length) grid.delete(k)
            }
          }
      }
    }
    each(entry.plan.walls, (w) => [min(w.ax, w.bx), min(w.az, w.bz), max(w.ax, w.bx), max(w.az, w.bz)])
    each(entry.plan.blocks, (b) => [b.x - b.r, b.z - b.r, b.x + b.r, b.z + b.r])
  }
  function add(tile, city) {
    if (gone || tiles.has(tile)) return
    const entry = { city, plan: plan(tile, city, { low, gantries }), boards: [] }
    tiles.set(tile, entry)
    file(entry, true)
    boardsFor(entry)
    // Tiles come in any order: a neighbour planned before this one could not see this one's slip roads.
    for (const [t, other] of tiles) {
      if (t === tile || abs(t.tx - tile.tx) > 1 || abs(t.ty - tile.ty) > 1) continue
      const x0 = tile.tx * TILE - 20, x1 = x0 + TILE + 40, z1 = -tile.ty * TILE + 20, z0 = z1 - TILE - 40
      const out = new Set(other.plan.walls.filter((w) => w.item && w.ax > x0 && w.ax < x1 && w.az > z0 && w.az < z1 && inLane(city, w)))
      if (!out.size) continue
      const items = new Set([...out].map((w) => w.item))
      file(other, false)
      other.plan.walls = other.plan.walls.filter((w) => !out.has(w))
      other.plan.items.guardrail = other.plan.items.guardrail.filter((it) => !items.has(it))
      file(other, true)
    }
    stale = true
  }
  function dropBoards(entry) {
    for (const m of entry.boards) {
      group.remove(m)
      m.geometry.dispose()
      const face = m.material[4]
      face.map.dispose()
      face.dispose()
      m.material[0].dispose()
      boardMaterials.delete(face)
    }
    entry.boards = []
  }
  function remove(tile) {
    const entry = tiles.get(tile)
    if (!entry) return
    dropBoards(entry)
    file(entry, false)
    tiles.delete(tile)
    stale = true
  }

  const ready = (async () => {
    if (!load) return false
    const jobs = [streetPack('highway-props', base, stamp ? '?v=' + stamp : '').then((pack) => {
      for (const g of pack) {
        if (gone || !slots[g.name]) { g.dispose(); continue }
        dress(g.name, g)
      }
      stale = true
      return true
    })]
    if (!n1 && proj)
      for (const name of FREEWAYS)
        jobs.push(fetch(new URL('./map/' + name + '.json' + (stamp ? '?v=' + stamp : ''), import.meta.url)).then((r) => (r.status === 200 ? r.json() : null)).then((data) => {
          if (gone || !data) return
          setGantries(name, data)
          // Tiles that came before the signs: plan their gantries now.
          for (const [tile, entry] of tiles) {
            dropBoards(entry)
            file(entry, false)
            entry.plan = plan(tile, entry.city, { low, gantries })
            file(entry, true)
            boardsFor(entry)
          }
          stale = true
        }))
    const done = await Promise.allSettled(jobs)
    return done[0].status === 'fulfilled' && done[0].value
  })()

  const counts = Object.fromEntries(KINDS.map((k) => [k, 0]))
  function update({ x = 0, z = 0, night = 0 } = {}) {
    if (!(abs(night - lastNight) < 0.002)) {
      lastNight = night
      glowMaterial.color.setScalar(0.35 + 1.4 * night)
      poolMaterial.color.setScalar(night)
      poolMesh.visible = night > 0.05
      const emissive = 0.12 + 0.3 * night
      for (const m of boardMaterials) m.emissiveIntensity = emissive
    }
    const dx = x - lastX, dz = z - lastZ
    if (!stale && dx * dx + dz * dz < 900) return
    stale = false
    lastX = x
    lastZ = z
    for (let ki = 0; ki < KINDS.length; ki++) { const k = KINDS[ki]; counts[k] = 0; shown[k] = 0 }
    let pools = 0
    const poolReach = reachOf('mast') * 0.6, poolArr = poolMesh.instanceMatrix.array
    for (const { plan: p } of tiles.values()) {
      for (let ki = 0; ki < KINDS.length; ki++) {
        const k = KINDS[ki], list = p.items[k], { meshes } = slots[k], reach = reachOf(k), cap = capOf(k)
        counts[k] += list.length
        for (let i = 0, len = list.length; i < len; i++) {
          const it = list[i]
          if (shown[k] >= cap || abs(it.x - x) > reach || abs(it.z - z) > reach) continue
          const off = shown[k]++ * 16
          for (let mi = 0; mi < meshes.length; mi++) meshes[mi].instanceMatrix.array.set(it.m, off)
        }
      }
      const pList = p.pools
      for (let i = 0, len = pList.length; i < len; i++) {
        if (pools >= POOLS) break
        const q = pList[i]
        if (abs(q.x - x) > poolReach || abs(q.z - z) > poolReach) continue
        const o = pools++ * 16
        poolArr[o + 12] = q.x; poolArr[o + 13] = q.y + 0.04; poolArr[o + 14] = q.z
      }
    }
    for (let ki = 0; ki < KINDS.length; ki++) {
      const k = KINDS[ki], c = shown[k]
      if (c === 0 && prevShown[k] === 0) continue
      prevShown[k] = c
      const meshes = slots[k].meshes
      for (let mi = 0; mi < meshes.length; mi++) {
        meshes[mi].count = c
        meshes[mi].instanceMatrix.needsUpdate = true
      }
    }
    if (pools > 0 || lastPools > 0) {
      poolMesh.count = pools
      poolMesh.instanceMatrix.needsUpdate = true
      lastPools = pools
    }
  }

  // Everything filed in the cells within reach of (x, z), each once, that passes near(item).
  function gather(kind, x, z, reach, near) {
    const out = [], seen = new Set()
    for (let cx = floor((x - reach) / GRID); cx <= floor((x + reach) / GRID); cx++)
      for (let cz = floor((z - reach) / GRID); cz <= floor((z + reach) / GRID); cz++) {
        const c = grid.get(cellKey(cx, cz))
        if (c) for (const item of c[kind]) if (!seen.has(item) && near(item)) seen.add(item), out.push(item)
      }
    return out
  }
  function walls(x, z, reach = 20) {
    return gather('walls', x, z, reach, (w) => !(min(w.ax, w.bx) - reach > x || max(w.ax, w.bx) + reach < x || min(w.az, w.bz) - reach > z || max(w.az, w.bz) + reach < z))
  }
  function blocks(x, z, reach = 20) {
    return gather('blocks', x, z, reach, (b) => abs(b.x - x) <= reach && abs(b.z - z) <= reach)
  }
  function dispose() {
    gone = true
    for (const entry of tiles.values()) dropBoards(entry)
    tiles.clear()
    grid.clear()
    for (const k of KINDS) for (const m of slots[k].meshes) { m.geometry.dispose(); m.dispose?.() }
    poolMesh.dispose?.()
    material.dispose()
    glowMaterial.dispose()
    poolGeo.dispose()
    poolTex.dispose()
    poolMaterial.dispose()
    scene?.remove(group)
  }
  return { group, add, remove, update, owns: motorway, walls, blocks, counts, ready, dispose, get gantries() { return gantries } }
}
