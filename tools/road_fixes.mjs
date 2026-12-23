#!/usr/bin/env node
// Corrections to the streets of the map pack, written to public/roadfixes.js and applied by City.add
// (roam.js). The pack itself is a fixed, hashed download (tools/get-map.sh), so it is never edited.
//
//   node tools/road_fixes.mjs        about a minute; rerun after a pack rebuild
//
// Widths in the pack are estimates (lanes x 3.5 m) and deck heights a model (tools/lifts.py), so in places
//   1. the two carriageways of a freeway overlap: they are moved apart, slip roads and all, and eased back;
//   2. decks that share their tar stand at two heights, a step across a lane: they are brought level;
//   3. a ramp climbs like a wall: the climb is spread out, keeping room to drive under every bridge;
//   4. a building stands on the road: it is moved to clear ground beside it, trimmed, or carried over it.
// None of this is survey data. It makes the model drivable, no more.
import { readFileSync, writeFileSync } from 'node:fs'
import { Terrain } from '../public/terrain.js'
import { flags as F, TILE } from '../public/roam.js'
import { manifest, tile } from '../tests/tiles.mjs'

const { hypot, abs, min, max, floor, round } = Math
const MAP = new URL('../public/map/', import.meta.url)
const raw = readFileSync(new URL('heights.bin', MAP))
const terrain = new Terrain(manifest.heights, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const T = (x, y) => terrain.height(x, -y)

const MEDIAN = 0.9 // metres left between two carriageways
const OVERLAP = 0.8 // overlaps smaller than this are left alone
const TAPER = 1 / 25 // how quickly a sideways shift eases off along the road
const GRADE = 0.1 // steepest climb of a deck or its ramps
const CLEAR = 4.8 // least height from one road up to the one above
const LEVEL = 2.2 // decks that share tar and differ by less than this belong at one height
const REACH = 220 // metres along the streets round a fault that may change
const MIDDLE = 1.5 // metres either side of a side street's centre line that no wall may stand in,
const SIDE = 2.55 // and how far from it a building that did is put: half the narrowest street and a kerb
const BEND = 2.6 // the same two at sharp bends, where a car swings wider
const BEND_SIDE = 3.2
const STEP = 15 // vertices at least this close where heights change

// ---- the streets as one graph (x east, y north, metres) ------------------------------------------
const vx = [], vy = [], lift = [], byKey = new Map(), ways = [], rails = [], tiles = []
const vertex = (X, Y, l) => {
  const k = X + ',' + Y + ',' + l
  let v = byKey.get(k)
  if (v === undefined) { byKey.set(k, (v = vx.length)); vx.push(X / 10); vy.push(Y / 10); lift.push(l / 10) }
  return v
}
for (const id of Object.keys(JSON.parse(readFileSync(new URL('tiles.idx.json', MAP))))) {
  const [tx, ty] = id.split('_').map(Number), t = tile(tx, ty)
  if (!t) continue
  tiles.push({ id, tx, ty, b: t.b ?? [], a: t.a ?? [], names: t.n ?? [], count: (t.r ?? []).length })
  ;(t.r ?? []).forEach(([kind, , fl, width, , , , flat, rise], i) => {
    const ids = []
    for (let k = 0; k < flat.length; k += 2) ids.push(vertex(tx * TILE * 10 + flat[k], ty * TILE * 10 + flat[k + 1], max(0, rise?.[k / 2] ?? 0)))
    ways.push({ id, tx, ty, i, kind, fl, w: width / 10, ids, flat })
  })
  for (const [kind, fl, flat, rise] of t.l ?? []) {
    if (kind !== 0 || fl & F.tunnel) continue
    const p = []
    for (let k = 0; k < flat.length; k += 2) { const x = tx * TILE + flat[k] / 10, y = ty * TILE + flat[k + 1] / 10; p.push([x, y, T(x, y) + max(0, rise?.[k / 2] ?? 0) / 10]) }
    rails.push(p)
  }
}
console.log(ways.length + ' ways, ' + vx.length + ' vertices')
const drives = (w) => w.kind <= 9 && !(w.fl & F.tunnel)
const ground = vx.map((_, v) => T(vx[v], vy[v]))
const H = ground.map((g, v) => g + lift[v])

const CELL = 50
const cellsOf = (ax, ay, bx, by, pad, f) => {
  for (let i = floor((min(ax, bx) - pad) / CELL); i <= floor((max(ax, bx) + pad) / CELL); i++)
    for (let j = floor((min(ay, by) - pad) / CELL); j <= floor((max(ay, by) + pad) / CELL); j++) f(i * 100003 + j)
}
function segments(list) {
  const grid = new Map()
  for (const w of list) for (let k = 0; k + 1 < w.ids.length; k++) {
    const a = w.ids[k], b = w.ids[k + 1], s = { w, a, b }
    cellsOf(vx[a], vy[a], vx[b], vy[b], 0, (c) => { const g = grid.get(c); g ? g.push(s) : grid.set(c, [s]) })
  }
  return grid
}
const foot = (x, y, s) => {
  const ax = vx[s.a], ay = vy[s.a], dx = vx[s.b] - ax, dy = vy[s.b] - ay, l2 = dx * dx + dy * dy
  const t = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : -1, l = Math.sqrt(l2) || 1
  return { t, dx: dx / l, dy: dy / l, x: ax + dx * t, y: ay + dy * t, d: hypot(x - ax - dx * t, y - ay - dy * t), h: H[s.a] + (H[s.b] - H[s.a]) * t }
}
const near = (grid, x, y, pad) => {
  const out = new Set()
  cellsOf(x, y, x, y, pad, (c) => { for (const s of grid.get(c) ?? []) out.add(s) })
  return out
}
const links = () => {
  const nb = new Map()
  const join = (a, b, d, w) => { const g = nb.get(a); g ? g.push([b, d, w]) : nb.set(a, [[b, d, w]]) }
  for (const w of ways) if (drives(w)) for (let k = 0; k + 1 < w.ids.length; k++) {
    const a = w.ids[k], b = w.ids[k + 1], d = hypot(vx[a] - vx[b], vy[a] - vy[b])
    join(a, b, d, w); join(b, a, d, w)
  }
  return nb
}

// ---- 1. carriageways moved apart ------------------------------------------------------------------
const mains = ways.filter((w) => w.kind === 0 && w.fl & F.oneway && !(w.fl & (F.link | F.tunnel)))
{
  const grid = segments(mains), want = new Map()
  for (const w of mains) for (let k = 0; k < w.ids.length; k++) {
    const v = w.ids[k], a = w.ids[max(0, k - 1)], b = w.ids[min(w.ids.length - 1, k + 1)]
    const l = hypot(vx[b] - vx[a], vy[b] - vy[a]) || 1, dx = (vx[b] - vx[a]) / l, dy = (vy[b] - vy[a]) / l
    for (const s of near(grid, vx[v], vy[v], 25)) {
      if (s.w === w) continue
      const f = foot(vx[v], vy[v], s)
      if (f.t < 0 || f.t > 1 || f.dx * dx + f.dy * dy > -0.8 || abs(f.h - H[v]) > CLEAR) continue
      const across = (f.x - vx[v]) * dy - (f.y - vy[v]) * dx // to the right: the median's side
      const need = (w.w + s.w.w) / 2 + MEDIAN - across
      if (across < 1.5 || need < MEDIAN + OVERLAP) continue
      const m = need / 2
      if (m > (want.get(v)?.m ?? 0)) want.set(v, { m, x: -dy, y: dx })
    }
  }
  // Eased off along every street that hangs on to the ones moved.
  const nb = links(), queue = [...want.keys()]
  for (let q = 0; q < queue.length; q++) {
    const v = queue[q], s = want.get(v)
    for (const [u, d] of nb.get(v) ?? []) {
      const m = s.m - d * TAPER
      if (m > 0.1 && m > (want.get(u)?.m ?? 0) + 0.02) { want.set(u, { m, x: s.x, y: s.y }); queue.push(u) }
    }
  }
  for (const [v, s] of want) {
    vx[v] = round((vx[v] + s.x * s.m) * 10) / 10
    vy[v] = round((vy[v] + s.y * s.m) * 10) / 10
    ground[v] = T(vx[v], vy[v])
    H[v] = lift[v] > 0 ? max(ground[v], H[v]) : ground[v]
  }
  var moved = new Set(want.keys())
  console.log('moved apart: ' + moved.size + ' vertices')
}

// ---- 2 and 3. heights, and forks ------------------------------------------------------------------
const lifted = (v) => H[v] - ground[v] > 0.05
const limit = (a, b, d) => max(GRADE * d, abs(ground[a] - ground[b]) + 0.02 * d)
const at = ([a, b, t]) => H[a] + (H[b] - H[a]) * t
const streets = ways.filter((w) => w.kind <= 7 && !(w.fl & F.tunnel))
const meet = (w, o) => w.ids.includes(o.ids[0]) || w.ids.includes(o.ids.at(-1)) || o.ids.includes(w.ids[0]) || o.ids.includes(w.ids.at(-1))
// A street near the ground leans with the ground (City.roadY): how much higher than its middle it is at p.
const tilt = (c) => { const l = at(c.q) - c.gq; return (1 - min(1, max(0, (l - 0.3) / 1.2))) * (c.gp - c.gq) }
// Every few metres of the list's streets: where the middle of one lies on the tar of another that runs beside it
// or meets it. p and q are the two spots as [vertex, vertex, share], d the distance between them.
function sharing(list, grid, on = () => true) {
  const out = []
  for (const w of list) for (let k = 0; k + 1 < w.ids.length; k++) {
    const a = w.ids[k], b = w.ids[k + 1], l = hypot(vx[b] - vx[a], vy[b] - vy[a])
    if (l < 0.05 || !on(a, b)) continue
    const see = [...near(grid, (vx[a] + vx[b]) / 2, (vy[a] + vy[b]) / 2, l / 2 + 18)].filter((s) => s.w !== w)
    if (!see.length || !(lifted(a) || lifted(b) || see.some((s) => lifted(s.a) || lifted(s.b)))) continue
    const n = Math.ceil(l / 4)
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n, x = vx[a] + (vx[b] - vx[a]) * t, y = vy[a] + (vy[b] - vy[a]) * t, h = H[a] + (H[b] - H[a]) * t, gp = T(x, y)
      for (const s of see) {
        if (!(lifted(a) || lifted(b) || lifted(s.a) || lifted(s.b))) continue
        const f = foot(x, y, s), room = (w.w + s.w.w) / 2
        if (f.t < 0 || f.t > 1 || f.d > room - 0.6) continue
        const along = abs(((vx[b] - vx[a]) * f.dx + (vy[b] - vy[a]) * f.dy) / l) > 0.8, joined = meet(w, s.w)
        // Across a street it meets, a ramp is level as far as that street's own tar goes.
        if (!along && !(joined && f.d < s.w.w / 2)) continue
        const c = { p: [a, b, t], q: [s.a, s.b, f.t], gp, gq: T(f.x, f.y) }
        out.push({ ...c, d: f.d, room, along, joined, dz: h - f.h - tilt(c), w, o: s.w, nx: x - f.x, ny: y - f.y, dx: f.dx, dy: f.dy })
      }
    }
  }
  return out
}
{
  const faults = new Set()
  for (const w of streets) for (let k = 0; k + 1 < w.ids.length; k++) {
    const a = w.ids[k], b = w.ids[k + 1], d = hypot(vx[a] - vx[b], vy[a] - vy[b])
    if ((lifted(a) || lifted(b)) && abs(H[a] - H[b]) > limit(a, b, d) + 0.35) faults.add(a).add(b)
  }
  const steep = faults.size
  const uneven = (c) => abs(c.dz) > 0.35 && (abs(c.dz) < LEVEL || (c.along && abs(c.dz) < CLEAR))
  for (const c of sharing(streets, segments(streets))) if (uneven(c)) for (const v of [c.p[0], c.p[1], c.q[0], c.q[1]]) faults.add(v)
  console.log('height faults: ' + steep + ' vertices on steep ramps, ' + (faults.size - steep) + ' on uneven decks')
  // What may change: the streets within REACH of a fault.
  const nb = links(), far = new Map([...faults].map((v) => [v, 0])), queue = [...faults]
  for (let q = 0; q < queue.length; q++) for (const [u, d] of nb.get(queue[q]) ?? []) {
    const s = far.get(queue[q]) + d
    if (s < REACH && s < (far.get(u) ?? Infinity) - 0.5) { far.set(u, s); queue.push(u) }
  }
  // More vertices there, on the line and at the height the road has now; closest near the faults themselves.
  const work = ways.filter((w) => drives(w) && w.ids.some((v) => far.has(v)))
  for (const w of work) {
    const ids = [w.ids[0]]
    for (let k = 0; k + 1 < w.ids.length; k++) {
      const a = w.ids[k], b = w.ids[k + 1], d = hypot(vx[a] - vx[b], vy[a] - vy[b]), from = min(far.get(a) ?? Infinity, far.get(b) ?? Infinity)
      const n = from < 40 ? Math.ceil(d / 7) : from < REACH ? Math.ceil(d / STEP) : 1
      const mix = (v) => min(1, max(0, (H[v] - ground[v] - 0.3) / 1.2))
      for (let j = 1; j < n; j++) {
        const t = j / n, v = vx.length, x = round((vx[a] + (vx[b] - vx[a]) * t) * 10) / 10, y = round((vy[a] + (vy[b] - vy[a]) * t) * 10) / 10, g = T(x, y), m = mix(a) * (1 - t) + mix(b) * t
        vx.push(x); vy.push(y); ground.push(g)
        H.push(lifted(a) || lifted(b) ? max(g, (1 - m) * (g + (H[a] - ground[a]) * (1 - t) + (H[b] - ground[b]) * t) + m * (H[a] + (H[b] - H[a]) * t)) : g)
        ids.push(v); far.set(v, from + min(t, 1 - t) * d)
      }
      ids.push(b)
    }
    w.ids = ids
  }
  const was = H.slice(), fixed = new Set()
  for (const w of ways) if (w.fl & F.tunnel) for (const v of w.ids) fixed.add(v)
  const free = (v) => far.has(v) && !fixed.has(v)
  const cross = (a, b, p, q) => {
    const rx = b[0] - a[0], ry = b[1] - a[1], sx = q[0] - p[0], sy = q[1] - p[1], d = rx * sy - ry * sx
    if (!d) return null
    const t = ((p[0] - a[0]) * sy - (p[1] - a[1]) * sx) / d, u = ((p[0] - a[0]) * ry - (p[1] - a[1]) * rx) / d
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null
  }
  const P = (v) => [vx[v], vy[v]]
  const railGrid = new Map()
  for (const r of rails) for (let k = 0; k + 1 < r.length; k++) cellsOf(r[k][0], r[k][1], r[k + 1][0], r[k + 1][1], 0, (c) => { const g = railGrid.get(c), s = [r[k], r[k + 1]]; g ? g.push(s) : railGrid.set(c, [s]) })
  // Road tunnels stay where they are, and a deck over one keeps clear of its roof (4.5 m).
  const passable = ways.filter((w) => w.kind <= 9)
  const push = (v, d) => { if (free(v)) H[v] = max(ground[v], H[v] + d) }
  const slide = ([a, b, t], d) => { const k = 1 / ((1 - t) ** 2 + t ** 2); push(a, d * (1 - t) * k); push(b, d * t * k) }

  // Heights from the pack's own, relaxed until every ramp, junction and crossing is satisfied.
  function solve() {
    const edges = [], bends = [], over = [], done = new Set(), all = segments(passable), grid = segments(streets)
    for (const w of work) for (let k = 0; k + 1 < w.ids.length; k++) {
      const a = w.ids[k], b = w.ids[k + 1], d = hypot(vx[a] - vx[b], vy[a] - vy[b])
      if (free(a) || free(b)) edges.push([a, b, d])
      if (k && free(a) && d > 1) { const z = w.ids[k - 1], e = hypot(vx[a] - vx[z], vy[a] - vy[z]); if (e > 1) bends.push([z, a, b, e, d]) }
    }
    const level = sharing(work.filter((w) => w.kind <= 7), grid, (a, b) => free(a) || free(b)).filter((c) => abs(c.dz) < LEVEL)
    for (const w of work) for (let k = 0; k + 1 < w.ids.length; k++) {
      const a = w.ids[k], b = w.ids[k + 1]
      if (!free(a) && !free(b)) continue
      const see = new Set(), tracks = new Set()
      cellsOf(vx[a], vy[a], vx[b], vy[b], 0, (c) => { for (const s of all.get(c) ?? []) see.add(s); for (const s of railGrid.get(c) ?? []) tracks.add(s) })
      for (const s of see) {
        if (s.a === a || s.a === b || s.b === a || s.b === b) continue
        const id = a < s.a ? a + '.' + b + '.' + s.a + '.' + s.b : s.a + '.' + s.b + '.' + a + '.' + b
        if (done.has(id)) continue
        done.add(id)
        const c = cross(P(a), P(b), P(s.a), P(s.b))
        if (!c) continue
        const h1 = was[a] + (was[b] - was[a]) * c[0], h2 = was[s.a] + (was[s.b] - was[s.a]) * c[1]
        if (abs(h1 - h2) < 3) continue
        const mine = [a, b, c[0]], theirs = [s.a, s.b, c[1]]
        over.push({ up: h1 > h2 ? mine : theirs, low: h1 > h2 ? theirs : mine, gap: s.w.fl & F.tunnel && h1 > h2 ? 5.2 : min(CLEAR, abs(h1 - h2)) })
      }
      for (const [p, q] of tracks) {
        const c = cross(P(a), P(b), p, q)
        if (!c) continue
        const h1 = was[a] + (was[b] - was[a]) * c[0], h2 = p[2] + (q[2] - p[2]) * c[1]
        if (abs(h1 - h2) < 3) continue
        over.push(h1 > h2 ? { up: [a, b, c[0]], rail: h2, gap: min(5.2, h1 - h2) } : { low: [a, b, c[0]], rail: h2, gap: min(CLEAR, h2 - h1) })
      }
    }
    for (let turn = 0; turn < 2500; turn++) {
      let worst = 0
      for (const [z, a, b, e, d] of bends) {
        // No sharp dip or crest: the climb changes by 7 % at most from one piece to the next.
        if (!lifted(a)) continue
        const g = (H[b] - H[a]) / d - (H[a] - H[z]) / e, m = abs(g) - 0.07
        if (m > 0) push(a, ((g > 0 ? 1 : -1) * m * 0.4 * d * e) / (d + e))
      }
      for (const c of level) {
        const e = at(c.p) - at(c.q) - tilt(c)
        if (abs(e) < 0.03) continue
        slide(c.p, -e * 0.4); slide(c.q, e * 0.4)
      }
      for (const [a, b, d] of edges) {
        const e = H[a] - H[b], most = limit(a, b, d)
        if (abs(e) <= most || !(lifted(a) || lifted(b))) continue
        const m = (abs(e) - most) * (e > 0 ? 1 : -1)
        worst = max(worst, abs(m))
        push(a, -m * 0.5); push(b, m * 0.5)
      }
      for (const c of over) {
        const e = c.gap - ((c.up ? at(c.up) : c.rail) - (c.low ? at(c.low) : c.rail))
        if (e <= 0.01) continue
        if (c.up) slide(c.up, c.low ? e * 0.5 : e)
        if (c.low) slide(c.low, c.up ? -e * 0.5 : -e)
      }
      if (worst < 0.02 && turn > 600) break
    }
    let short = 0, still = 0
    for (const c of over) if ((c.up ? at(c.up) : c.rail) - (c.low ? at(c.low) : c.rail) < c.gap - 0.3) short++
    for (const [a, b, d] of edges) if ((lifted(a) || lifted(b)) && abs(H[a] - H[b]) > limit(a, b, d) + 0.35) still++
    const left = sharing(work.filter((w) => w.kind <= 7), grid, (a, b) => free(a) || free(b)).filter(uneven)
    console.log('  ' + still + ' steep pieces, ' + left.length + ' uneven spots, ' + short + ' of ' + over.length + ' crossings short of room')
    return left
  }
  // Decks that still stand at two heights on shared tar are forks (or strangers side by side) where one has to
  // climb away: those are moved apart sideways, and the heights worked out again.
  const shift = new Map(), x0 = vx.slice(), y0 = vy.slice()
  let left = solve()
  for (let pass = 0; pass < 4 && left.length; pass++) {
    const pairs = left.filter((c) => c.along)
    const D = (v) => shift.get(v) ?? shift.set(v, [0, 0]).get(v)
    const pieces = []
    for (const w of work) for (let k = 0; k + 1 < w.ids.length; k++) { const a = w.ids[k], b = w.ids[k + 1]; if (free(a) || free(b)) pieces.push([a, b, hypot(x0[a] - x0[b], y0[a] - y0[b])]) }
    // Which side each of the two belongs on: the side it is on further along, away from where they part.
    const sides = new Map()
    for (const c of pairs) {
      const s = c.nx * -c.dy + c.ny * c.dx, id = c.w.id + '/' + c.w.i + '|' + c.o.id + '/' + c.o.i
      sides.set(id, (sides.get(id) ?? 0) + s)
      c.id = id
    }
    const goal = pairs.map((c) => { const s = sides.get(c.id) >= 0 ? 1 : -1; return { p: c.p, q: c.q, x: -c.dy * s, y: c.dx * s, need: c.room + 0.4 } })
    const X = ([a, b, t], i) => (i ? y0 : x0)[a] * (1 - t) + (i ? y0 : x0)[b] * t + D(a)[i] * (1 - t) + D(b)[i] * t
    const move = ([a, b, t], x, y) => { for (const [v, m] of [[a, 1 - t], [b, t]]) if (free(v)) { const s = D(v); s[0] += x * m; s[1] += y * m; const l = hypot(...s); if (l > 6) { s[0] *= 6 / l; s[1] *= 6 / l } } }
    for (let turn = 0; turn < 1200; turn++) {
      if (turn < 1000) for (const g of goal) {
        const across = (X(g.p, 0) - X(g.q, 0)) * g.x + (X(g.p, 1) - X(g.q, 1)) * g.y, e = g.need - across
        if (e > 0.05) { move(g.p, g.x * e * 0.3, g.y * e * 0.3); move(g.q, -g.x * e * 0.3, -g.y * e * 0.3) }
      }
      for (const [a, b, d] of pieces) {
        const s = shift.get(a), u = shift.get(b)
        if (!s && !u) continue
        const p = s ?? D(a), q = u ?? D(b), ex = p[0] - q[0], ey = p[1] - q[1], l = hypot(ex, ey), most = 0.1 * d + 0.02
        if (l <= most) continue
        const m = (0.5 * (l - most)) / l, fa = free(a), fb = free(b)
        if (fa) { p[0] -= ex * m * (fb ? 1 : 2); p[1] -= ey * m * (fb ? 1 : 2) }
        if (fb) { q[0] += ex * m * (fa ? 1 : 2); q[1] += ey * m * (fa ? 1 : 2) }
      }
    }
    for (const [v, [x, y]] of shift) {
      if (!free(v) || hypot(x, y) < 0.1) continue
      vx[v] = round((x0[v] + x) * 10) / 10; vy[v] = round((y0[v] + y) * 10) / 10
      const l = was[v] - ground[v]
      ground[v] = T(vx[v], vy[v])
      if (l <= 0.05) was[v] = ground[v]
      moved.add(v)
    }
    for (let v = 0; v < H.length; v++) if (far.has(v)) H[v] = max(ground[v], was[v])
    left = solve()
  }
  for (let v = 0; v < H.length; v++) if (abs(H[v] - was[v]) > 0.05) moved.add(v)
  for (const c of left) if (abs(c.dz) > 0.6) console.log('  left: ' + round(vx[c.p[0]]) + ',' + round(-vy[c.p[0]]) + ' ' + c.dz.toFixed(1) + ' m, ' + c.d.toFixed(1) + ' of ' + c.room.toFixed(1) + (c.along ? '' : ' across'))
}

// ---- 4. buildings on the road ---------------------------------------------------------------------
// No building is ever left out. One that stands on a road is moved to the nearest clear ground, with whatever
// stands on it; one too large for that has just the part on the road cut away; and what bridges a road (a toll
// gate) or cannot be helped otherwise is carried over it.
const FIX = {}
const fixOf = (id) => (FIX[id] ??= { n: 0, m: 0, r: {}, b: {} })
{
  const grid = segments(ways.filter((w) => w.kind <= 8 && !(w.fl & F.tunnel)))
  const inside = (p, x, y) => {
    let odd = false
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) odd = !odd
    return odd
  }
  const areaOf = (p) => { let a = 0; for (let k = 0; k < p.length; k += 2) { const j = (k + 2) % p.length; a += (p[k] * p[j + 1] - p[j] * p[k + 1]) / 2 } return a }
  const boxOf = (p) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (let k = 0; k < p.length; k += 2) { b[0] = min(b[0], p[k]); b[1] = min(b[1], p[k + 1]); b[2] = max(b[2], p[k]); b[3] = max(b[3], p[k + 1]) } return b }
  const by = (p, x, y) => p.map((v, k) => v + (k % 2 ? y : x))
  const apart = (ax, ay, bx, by, px, py, qx, qy) => { // distance between two segments
    const to = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? min(1, max(0, ((x - ax) * dx + (y - ay) * dy) / l)) : 0; return hypot(x - ax - dx * t, y - ay - dy * t) }
    const s = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (s(ax, ay, bx, by, px, py) * s(ax, ay, bx, by, qx, qy) < 0 && s(px, py, qx, qy, ax, ay) * s(px, py, qx, qy, bx, by) < 0) return 0
    return min(to(ax, ay, px, py, qx, qy), to(bx, by, px, py, qx, qy), to(px, py, ax, ay, bx, by), to(qx, qy, ax, ay, bx, by))
  }
  // Buildings and water by cell, read in tile by tile where they are needed (the whole map does not fit), and railways.
  const shelf = new Map(), wet = new Map(), track = new Map(), fences = new Map(), byTile = new Map(), walls = JSON.parse(readFileSync(new URL('barriers.json', MAP))).tiles, rows = new Map(tiles.map((t) => [t.id, t]))
  const file = (map, b, pad, v) => cellsOf(b[0], b[1], b[2], b[3], pad, (c) => { const g = map.get(c); g ? g.push(v) : map.set(c, [v]) })
  const from = (map, b, pad) => { const s = new Set(); cellsOf(b[0], b[1], b[2], b[3], pad, (c) => { for (const v of map.get(c) ?? []) s.add(v) }); return s }
  const placeIn = (t) => (f) => f.map((v, k) => (k % 2 ? t.ty : t.tx) * TILE + v / 10)
  const make = (t) => { const place = placeIn(t); return t.b.map((b, i) => { const p = place(b[5]); return { t, i, p, holes: (b[6] ?? []).map(place), h: b[0] / 10, base: b[1] / 10, box: boxOf(p), name: t.names[b[4]] ?? '' } }) }
  const open = (tx, ty) => {
    const id = tx + '_' + ty, t = rows.get(id)
    if (!t || byTile.has(id)) return byTile.get(id) ?? []
    const list = make(t)
    byTile.set(id, list)
    for (const o of list) file(shelf, o.box, 0, o)
    for (const a of t.a) if (a[0] === 1) { const p = placeIn(t)(a[1]); file(wet, boxOf(p), 0, p) }
    for (const [, , , line] of walls[id] ?? []) if (Array.isArray(line)) { const p = placeIn(t)(line); for (let k = 0; k + 3 < p.length; k += 2) { const f = p.slice(k, k + 4); file(fences, boxOf(f), 0, f) } }
    return list
  }
  for (const r of rails) for (let k = 0; k + 1 < r.length; k++) file(track, boxOf([r[k][0], r[k][1], r[k + 1][0], r[k + 1][1]]), 0, [r[k], r[k + 1]])

  // The roads a building at p stands on or closer to than pad: [way piece, height of the road over its floor].
  function roads(o, p, box, pad) {
    const g = T((box[0] + box[2]) / 2, (box[1] + box[3]) / 2), out = []
    for (const s of from(grid, box, 22)) {
      const r = s.w.w / 2 + pad(s)
      if (r <= 0 || max(vx[s.a], vx[s.b]) < box[0] - r || min(vx[s.a], vx[s.b]) > box[2] + r || max(vy[s.a], vy[s.b]) < box[1] - r || min(vy[s.a], vy[s.b]) > box[3] + r) continue
      let hit = inside(p, vx[s.a], vy[s.a]) || inside(p, vx[s.b], vy[s.b])
      for (let k = 0; k < p.length && !hit; k += 2) { const j = (k + 2) % p.length; hit = apart(p[k], p[k + 1], p[j], p[j + 1], vx[s.a], vy[s.a], vx[s.b], vy[s.b]) < r }
      if (!hit) continue
      const low = max(0, min(H[s.a], H[s.b]) - g), high = max(0, max(H[s.a], H[s.b]) - g)
      if (o.base >= high + 4 || o.h <= low - 1.2) continue // passes over the road, or under its deck
      out.push([s, high])
    }
    return out
  }
  const wideOf = (s) => s.w.kind <= 2 || s.w.ids.some(lifted)
  // What counts as standing on a road: its whole width for main roads and ramps; for the others, whose widths
  // are guesses (tools/road_widths.mjs narrows them), the middle that a car needs.
  const onRoad = (s) => (wideOf(s) ? -0.4 : (tight(s) ? BEND : MIDDLE) - s.w.w / 2)
  // Whether the street turns by 60 degrees or more within a few metres of this piece.
  const turns = new Map()
  function tight(s) {
    let set = turns.get(s.w)
    if (!set) {
      turns.set(s.w, (set = new Set()))
      const v = s.w.ids, h = [], cum = [0]
      for (let k = 0; k + 1 < v.length; k++) { h.push(Math.atan2(vy[v[k + 1]] - vy[v[k]], vx[v[k + 1]] - vx[v[k]])); cum.push(cum[k] + hypot(vx[v[k + 1]] - vx[v[k]], vy[v[k + 1]] - vy[v[k]])) }
      for (let i = 1; i < h.length; i++) {
        let sum = 0
        for (let k = i; k < h.length && cum[k] - cum[i] < 14; k++) {
          sum += Math.atan2(Math.sin(h[k] - h[k - 1]), Math.cos(h[k] - h[k - 1]))
          if (abs(sum) > 1.05) { for (let j = i - 1; j <= k; j++) set.add(v[j] + '.' + v[j + 1]); break }
        }
      }
    }
    // Of a long piece only the end at the bend matters, but it is not worth cutting pieces up for.
    return set.has(s.a + '.' + s.b) && hypot(vx[s.b] - vx[s.a], vy[s.b] - vy[s.a]) < 30
  }
  // A building right across a street of its own tile on the ground: City.add carries it over by itself.
  // Not a home, though: a house or a hut on columns in the middle of a street is only a mapping slip.
  const HOMES = new Set([1, 2, 12, 13, 14]) // house, residential, shed, garage, hut (tools/osm_tiles.py)
  const home = (o) => HOMES.has(o.t.b[o.i][3]) && abs(areaOf(o.p)) < 300
  const own = (o, s) => {
    if (home(o) || wideOf(s) || s.w.id !== o.t.id || moved.has(s.a)) return false
    if (inside(o.p, vx[s.a], vy[s.a]) || inside(o.p, vx[s.b], vy[s.b])) return true
    for (let k = 0; k < o.p.length; k += 2) { const j = (k + 2) % o.p.length; if (!apart(o.p[k], o.p[k + 1], o.p[j], o.p[j + 1], vx[s.a], vy[s.a], vx[s.b], vy[s.b])) return true }
    return false
  }
  // Room kept beyond the tar as the pack has it, or as narrow as tools/road_widths.mjs may draw a guessed width.
  const verge = (s) => s.pad ?? (s.w.kind === 8 ? 0.2 : wideOf(s) || s.w.kind < 3 || s.w.fl & 128 ? 0.8
    : min(0.8, max(tight(s) ? BEND_SIDE : SIDE, (s.w.fl & F.oneway ? 3.2 : s.w.kind < 6 ? 5.5 : 4.2) / 2 + 0.45) - s.w.w / 2))
  const overlap = (p, pb, q, qb) => {
    if (pb[0] > qb[2] || pb[2] < qb[0] || pb[1] > qb[3] || pb[3] < qb[1]) return false
    if (inside(q, p[0], p[1]) || inside(p, q[0], q[1])) return true
    for (let i = 0; i < p.length; i += 2) for (let k = 0; k < q.length; k += 2) {
      const a = (i + 2) % p.length, b = (k + 2) % q.length
      if (apart(p[i], p[i + 1], p[a], p[a + 1], q[k], q[k + 1], q[b], q[b + 1]) < 0.4) return true
    }
    return false
  }
  const toWall = (p, f) => { let d = Infinity; for (let k = 0; k < p.length; k += 2) { const j = (k + 2) % p.length; d = min(d, apart(p[k], p[k + 1], p[j], p[j + 1], ...f)) } return d }
  // Streets keep their full width for the last metres before a junction or an end.
  const uses = new Uint8Array(vx.length)
  for (const w of ways) w.ids.forEach((v, i) => { uses[v] = min(9, uses[v] + (i && i < w.ids.length - 1 ? 1 : 2)) })
  // The pieces of such ends that an outline reaches into.
  const mouths = (o, p, box) => {
    const out = []
    for (const [s] of roads(o, p, box, () => 0.1)) if (s.w.kind <= 7 && !wideOf(s)) for (const [a, b] of [[s.a, s.b], [s.b, s.a]]) {
      if (!(uses[a] >= 2)) continue
      const l = hypot(vx[b] - vx[a], vy[b] - vy[a]) || 1, t = min(1, 2.5 / l), x = vx[a] + (vx[b] - vx[a]) * t, y = vy[a] + (vy[b] - vy[a]) * t
      if (toWall(p, [vx[a], vy[a], x, y]) < s.w.w / 2 + 0.1) out.push({ s, a, x, y })
    }
    return out
  }
  // The same as pieces of road for trim().
  const stubs = (o, p, box) => mouths(o, p, box).map(({ s, a, x, y }) => { vx.push(x); vy.push(y); return [{ w: s.w, a, b: vx.length - 1, pad: 0.12 }, 0] })
  // Whether the group may stand (x, y) from where it is.
  function clear(group, x, y) {
    for (const o of group) {
      const p = by(o.p, x, y), box = boxOf(p)
      for (const [a, b] of from(track, box, 5)) for (let k = 0; k < p.length; k += 2) { const j = (k + 2) % p.length; if (apart(p[k], p[k + 1], p[j], p[j + 1], a[0], a[1], b[0], b[1]) < 3) return false }
      for (const w of from(wet, box, 0)) if (overlap(p, box, w, boxOf(w))) return false
      for (const u of from(shelf, box, 1)) if (!group.includes(u) && overlap(p, box, u.p, u.box)) return false
      for (const f of from(fences, box, 0)) if (toWall(p, f) < 0.2 && toWall(o.p, f) >= 0.2) return false
      if (roads(o, p, box, verge).length) return false
    }
    return true
  }
  // The outline without the roads on it, as [outer ring, hole, ...] pieces: drawn on a fine grid and traced.
  function trim(o, list) {
    const C = 0.4, x0 = o.box[0] - 2 * C, y0 = o.box[1] - 2 * C, nx = Math.ceil((o.box[2] - x0) / C) + 3, ny = Math.ceil((o.box[3] - y0) / C) + 3, on = new Uint8Array(nx * ny)
    for (const [ring, v] of [[o.p, 1], ...o.holes.map((h) => [h, 0])]) for (let j = 0; j < ny; j++) {
      const y = y0 + (j + 0.5) * C, xs = []
      for (let k = 0; k < ring.length; k += 2) { const m = (k + 2) % ring.length; if (ring[k + 1] > y !== ring[m + 1] > y) xs.push(ring[k] + ((y - ring[k + 1]) / (ring[m + 1] - ring[k + 1])) * (ring[m] - ring[k])) }
      xs.sort((a, b) => a - b)
      for (let k = 0; k + 1 < xs.length; k += 2) for (let i = max(0, Math.ceil((xs[k] - x0) / C - 0.5)); i < nx && x0 + (i + 0.5) * C < xs[k + 1]; i++) on[j * nx + i] = v
    }
    let was = 0, is = 0
    for (const v of on) was += v
    for (const [s] of list) {
      const r = s.w.w / 2 + verge(s) + 0.4, ax = vx[s.a], ay = vy[s.a], dx = vx[s.b] - ax, dy = vy[s.b] - ay, l = dx * dx + dy * dy || 1
      for (let j = max(0, floor((min(ay, ay + dy) - r - y0) / C)); j < min(ny, (max(ay, ay + dy) + r - y0) / C + 1); j++) for (let i = max(0, floor((min(ax, ax + dx) - r - x0) / C)); i < min(nx, (max(ax, ax + dx) + r - x0) / C + 1); i++) {
        const x = x0 + (i + 0.5) * C - ax, y = y0 + (j + 0.5) * C - ay, t = min(1, max(0, (x * dx + y * dy) / l))
        if (hypot(x - dx * t, y - dy * t) < r) on[j * nx + i] = 0
      }
    }
    for (const v of on) is += v
    const free = (x, y) => list.every(([s]) => { const f = foot(x, y, s), d = f.t < 0 ? hypot(x - vx[s.a], y - vy[s.a]) : f.t > 1 ? hypot(x - vx[s.b], y - vy[s.b]) : f.d; return d >= s.w.w / 2 + verge(s) })
    // Outline of the cells left, kept on the left hand: outer rings run one way, holes the other.
    const at = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && on[j * nx + i], next = new Map(), W = nx + 1
    const edge = (a, b) => { const g = next.get(a); g ? g.push(b) : next.set(a, [b]) }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (at(i, j)) {
      const v = j * W + i
      if (!at(i, j - 1)) edge(v, v + 1)
      if (!at(i + 1, j)) edge(v + 1, v + 1 + W)
      if (!at(i, j + 1)) edge(v + 1 + W, v + W)
      if (!at(i - 1, j)) edge(v + W, v)
    }
    const outer = [], inner = []
    for (const [start] of next) while (next.get(start)?.length) {
      const loop = [start]
      let v = start, dir = 0
      for (;;) {
        const g = next.get(v)
        // Where two cells touch at a corner only, turn left: they stay two pieces.
        let k = 0
        if (g.length > 1) k = g.findIndex((u) => u - v === { 1: W, [W]: -1, [-1]: -W, [-W]: 1 }[dir])
        const u = g.splice(max(0, k), 1)[0]
        dir = u - v; v = u
        if (v === start) break
        loop.push(v)
      }
      let pts = loop.map((v) => [x0 + (v % W) * C, y0 + floor(v / W) * C])
      // Straight walls again: drop the steps, and put corners back on the building's own.
      const far = (p, a, b) => { const l = hypot(b[0] - a[0], b[1] - a[1]); return l ? abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l : hypot(p[0] - a[0], p[1] - a[1]) }
      const thin = (a, b) => { let m = 0, at = -1; for (let i = a + 1; i < b; i++) { const d = far(pts[i], pts[a], pts[b]); if (d > m) { m = d; at = i } } return m > 0.5 ? [...thin(a, at), ...thin(at, b)] : [pts[a]] }
      let mid = 0
      for (let i = 0; i < pts.length; i++) if (hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]) > hypot(pts[mid][0] - pts[0][0], pts[mid][1] - pts[0][1])) mid = i
      pts.push(pts[0])
      const ring = []
      for (let q of [...thin(0, mid), ...thin(mid, pts.length - 1)]) {
        let best = 0.9
        for (const r of [o.p, ...o.holes]) for (let k = 0; k < r.length; k += 2) { const d = hypot(r[k] - q[0], r[k + 1] - q[1]); if (d < best && free(r[k], r[k + 1])) { best = d; q = [r[k], r[k + 1]] } }
        if (!ring.length || hypot(ring.at(-2) - q[0], ring.at(-1) - q[1]) > 0.05) ring.push(q[0], q[1])
      }
      if (ring.length < 6) continue
      const a = areaOf(ring)
      if (a > 6) outer.push([ring, a]); else if (a < -4) inner.push(ring)
    }
    outer.sort((a, b) => b[1] - a[1])
    const pieces = outer.filter(([, a], i) => !i || a > 25).map(([r]) => [r])
    for (const h of inner) pieces.find(([r]) => inside(r, h[0], h[1]))?.push(h)
    return { pieces, share: is / was }
  }

  const count = { moved: 0, trimmed: 0, carried: 0 }, done = new Set(), dist = []
  const flagged = []
  for (const t of tiles) {
    const bad = make(t).filter((o) => { const on = roads(o, o.p, o.box, onRoad).filter(([s]) => s.w.kind <= 7); return on.some(([s]) => wideOf(s) || !own(o, s)) && (on.some(([s]) => wideOf(s)) || !on.some(([s]) => own(o, s))) })
    if (!bad.length) continue
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) open(t.tx + i, t.ty + j)
    for (const o of bad) flagged.push(byTile.get(t.id)[o.i])
  }
  const save = (o, v) => { const f = fixOf(o.t.id); f.m = o.t.b.length; f.b[o.i] = v }
  const tell = (o, v) => list.push([Math.round((o.box[0] + o.box[2]) / 2) + ',' + -Math.round((o.box[1] + o.box[3]) / 2), abs(areaOf(o.p)).toFixed(0) + ' m2', o.name, v].join('  '))
  const list = []
  let close = 0, shrunk = 0, corners = 0
  for (const o of flagged) {
    if (done.has(o)) continue
    // The parts of one building belong together: a tower and what it stands on.
    const group = [o], size = abs(areaOf(o.p)), low = min(o.box[2] - o.box[0], o.box[3] - o.box[1])
    for (let k = 0; k < group.length; k++) for (const u of byTile.get(o.t.id)) if (!group.includes(u) && !done.has(u) && overlap(group[k].p.slice(), group[k].box, u.p, u.box)
      && (u.base > 0 || group[k].base > 0 || inside(group[k].p, (u.box[0] + u.box[2]) / 2, (u.box[1] + u.box[3]) / 2) || inside(u.p, (group[k].box[0] + group[k].box[2]) / 2, (group[k].box[1] + group[k].box[3]) / 2))) group.push(u)
    const under = roads(o, o.p, o.box, onRoad).filter(([s]) => s.w.kind <= 7)
    const gate = /\btoll\b|plaza/i.test(o.name) && under.some(([s]) => s.w.kind === 0 && !(s.w.fl & F.link))
    const shift = (most) => {
      let good = null // clear of the lanes, but at the full width of a street's last metres
      for (let d = 0.5; d <= most && !(good && d > good[2] + 3); d += d < 6 ? 0.5 : 1) for (let k = 0; k < 32; k++) {
        const x = round(Math.cos((k * Math.PI) / 16) * d * 10) / 10, y = round(Math.sin((k * Math.PI) / 16) * d * 10) / 10
        if (!clear(group, x, y)) continue
        if (!group.some((u) => { const p = by(u.p, x, y); return mouths(u, p, boxOf(p)).length })) return [x, y, d]
        good ??= [x, y, d]
      }
      return good
    }
    const settle = (s) => {
      for (const u of group) { u.p = by(u.p, s[0], s[1]); u.holes = u.holes.map((h) => by(h, s[0], s[1])); u.box = boxOf(u.p); file(shelf, u.box, 0, u); save(u, [round(s[0] * 10), round(s[1] * 10)]); done.add(u) }
      count.moved++; dist.push(s[2]); tell(o, 'moved ' + s[2] + ' m')
      // A corner still in the mouth of a street comes off.
      const at = group.length === 1 && !/station/i.test(o.name) ? stubs(o, o.p, o.box) : []
      const cut = at.length ? trim(o, at) : null
      if (cut?.pieces.length === 1 && cut.share > 0.7) { keep(cut); count.trimmed--; corners++ }
    }
    const keep = (cut) => {
      const dm = (r) => r.map((v, k) => round((v - (k % 2 ? o.t.ty : o.t.tx) * TILE) * 10))
      save(o, { p: cut.pieces.map((piece) => piece.map(dm)) })
      count.trimmed++; tell(o, 'trimmed to ' + round(cut.share * 100) + ' % in ' + cut.pieces.length)
    }
    done.add(o)
    let s = gate ? null : shift(size < 1500 ? 8 + low / 2 : 6)
    if (s) { settle(s); continue }
    // Merely close to a bend: not worth cutting a house for.
    if (!roads(o, o.p, o.box, (q) => (wideOf(q) ? -0.4 : MIDDLE - q.w.w / 2)).some(([q]) => q.w.kind <= 7)) { close++; continue }
    if (!gate) {
      const cut = trim(o, [...roads(o, o.p, o.box, verge).filter(([s]) => s.w.kind <= 7), ...stubs(o, o.p, o.box)])
      if (cut.pieces.length && cut.share > 0.6) {
        keep(cut)
        continue
      }
      // A bus station belongs to its stop in the middle of the street: it rather stays, as a roof over the lanes.
      s = size < 1500 && !/station/i.test(o.name) ? shift(60) : null
      if (s) { settle(s); continue }
      // Better half a cottage than one on stilts.
      if (size < 300 && cut.pieces.length && cut.share > 0.25 && !/station/i.test(o.name)) { keep(cut); continue }
      // No room for it as it is: a little smaller, it finds some.
      const was = o.p, box = o.box, cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2
      let made = false
      if (size < 300 && group.length === 1 && !/station/i.test(o.name)) for (const k of [0.8, 0.65, 0.5]) {
        o.p = was.map((v, i) => (i % 2 ? cy + (v - cy) * k : cx + (v - cx) * k)); o.box = boxOf(o.p)
        const at = shift(60)
        if (!at) continue
        o.p = by(o.p, at[0], at[1]); o.box = boxOf(o.p); file(shelf, o.box, 0, o)
        keep({ pieces: [[o.p]], share: k * k }); count.trimmed--; count.moved++; shrunk++; dist.push(at[2])
        made = true
        break
      }
      if (made) continue
      o.p = was; o.box = box
    }
    save(o, round((max(...under.map(([, l]) => l)) + 4.8) * 10) / 10)
    count.carried++; tell(o, 'carried over')
  }
  dist.sort((a, b) => a - b)
  console.log('buildings on roads: ' + flagged.length + '; ' + count.moved + ' moved (half of them under ' + dist[dist.length >> 1] + ' m, at most ' + dist.at(-1) + ' m), ' + count.trimmed + ' trimmed, ' + count.carried + ' carried over, none left out' + '; ' + shrunk + ' of those moved also made smaller, ' + corners + ' lost a corner, ' + close + ' close to a bend left as they are')
  if (process.argv.includes('--list')) console.log(list.join('\n'))
}

// ---- output ---------------------------------------------------------------------------------------
// tile: { n: ways in the tile, r: { way: [the pack's own first x, first y and length, line dm, lift dm or 0] }, m: buildings in the tile,
//   b: { building: [dx, dy] dm moved | { p: [[outline, hole, ...], ...] dm } what is left of it | its new base, m } }
let changed = 0
for (const w of ways) {
  if (!drives(w) || !w.ids.some((v) => moved.has(v))) continue
  changed++
  const flat = [], rise = []
  for (const v of w.ids) { flat.push(round((vx[v] - w.tx * TILE) * 10), round((vy[v] - w.ty * TILE) * 10)); const l = round((H[v] - ground[v]) * 10); rise.push(l > 1 ? l : 0) }
  fixOf(w.id).r[w.i] = [w.flat[0], w.flat[1], w.flat.length, flat, rise.some((l) => l) ? rise : 0]
}
const counts = new Map(tiles.map((t) => [t.id, t.count]))
for (const id in FIX) FIX[id].n = counts.get(id)
const text = '// Made by tools/road_fixes.mjs from map pack ' + manifest.stamp + ': corrections to its streets, applied by City.add. Do not edit.\n'
  + '// Derived from OpenStreetMap, © OpenStreetMap contributors, ODbL 1.0.\nexport const FIXES = {\n'
  + Object.keys(FIX).sort().map((id) => JSON.stringify(id) + ':' + JSON.stringify(FIX[id])).join(',\n') + '\n}\n'
writeFileSync(new URL('../public/roadfixes.js', import.meta.url), text)
console.log(changed + ' ways in ' + Object.keys(FIX).length + ' tiles, ' + (text.length / 1024).toFixed(0) + ' kB')
