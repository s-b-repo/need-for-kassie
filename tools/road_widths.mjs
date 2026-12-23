#!/usr/bin/env node
// Narrower streets where houses stand close, written to public/roadwidths.js and applied by City.add
// (roam.js). The map pack itself is a fixed, hashed download (tools/get-map.sh), so it is never edited.
//
//   node tools/road_widths.mjs       a few minutes; rerun after a pack rebuild or tools/road_fixes.mjs
//
// OpenStreetMap seldom says how wide a street is. The pack then assumes a width for the class of road
// (6.5 m for a residential street), which in dense parts lays tar inside the houses. Such a street is
// drawn as wide as the houses beside it leave room for, but never narrower than cars can drive.
// Streets with a surveyed width, main roads and raised roads keep theirs. A house that is still on the
// tar, or where a turning car's flank passes, is then shifted off it, by 3 m at most (10 m if it stands
// in the driving line), where there is room. One hemmed in beside a sharp bend has the corner that faces
// the bend cut off, as builders do; none is ever left out.
// Buildings road_fixes.mjs has placed, tall ones and those with a poster or a shop pinned to them stay.
// None of this is survey data.
import { readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { Terrain } from '../public/terrain.js'
import { City, along, inside, flags as F } from '../public/roam.js'
import { FIXES } from '../public/roadfixes.js'
import { manifest, tile } from '../tests/tiles.mjs'

const { min, max, floor, abs, hypot, sin, cos } = Math
export const KERB = 0.4 // metres kept between the tar and a wall
export const LEAST = { two: 4.2, one: 3.2, through: 5.5 } // narrowest: side street, one-way, busier street
const TAGGED = 128 // the pack's flag for a width surveyed in OpenStreetMap (tools/osm_tiles.py F_WIDTH)
const STEP = 1, CELL = 25

export const MOVE = 3 // furthest a house is shifted, metres
export const FAR = 10 // and one that stands in the driving line, where nothing nearer is free
const LINE = 1.7, PASS = 1.9 // a wall this near the centre line is in it; what a car needs to get by
const BEND = 3.4, TIGHT = 2.8, SHARP = 0.6 // room for a car's flank beside a bend this sharp (radians over 8 m), and the least of it

export const least = (kind, fl) => fl & F.oneway ? LEAST.one : kind < 6 ? LEAST.through : LEAST.two
export const guessed = (kind, fl) => kind >= 3 && kind <= 7 && !(fl & (TAGGED | F.tunnel))

// The nearest wall to either side of a street, in metres from its centre line.
export function room(city, e) {
  let best = Infinity
  const at = {}
  for (let s = min(2, e.len / 2); s <= max(e.len - 2, e.len / 2); s += STEP) {
    along(e, s, at)
    const { x, z } = at, fx = sin(at.h), fz = -cos(at.h), R = e.width / 2 + KERB
    for (let i = floor((x - R) / CELL); i <= floor((x + R) / CELL); i++)
      for (let j = floor((z - R) / CELL); j <= floor((z + R) / CELL); j++) {
        for (const w of city.cell(i, j)?.walls ?? []) {
          const b = w.building
          if (!b || b.made || b.over) continue
          const dx = w.x1 - w.x0, dz = w.z1 - w.z0, l = dx * dx + dz * dz, t = l ? max(0, min(1, ((x - w.x0) * dx + (z - w.z0) * dz) / l)) : 0
          const vx = w.x0 + dx * t - x, vz = w.z0 + dz * t - z
          // A wall ahead, past the end of a cul-de-sac, says nothing about its width.
          if (abs(vx * fx + vz * fz) > abs(vx * fz - vz * fx)) continue
          best = min(best, hypot(vx, vz))
        }
      }
  }
  return best
}

const apartP = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? max(0, min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0
  return hypot(x - ax - dx * t, z - az - dz * t)
}
export function apart(a, b, c, d, e, f, g, h) { // between two segments
  const D = (c - a) * (h - f) - (d - b) * (g - e)
  if (D) {
    const t = ((e - a) * (h - f) - (f - b) * (g - e)) / D, u = ((e - a) * (d - b) - (f - b) * (c - a)) / D
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0
  }
  return min(apartP(a, b, e, f, g, h), apartP(c, d, e, f, g, h), apartP(e, f, a, b, c, d), apartP(g, h, a, b, c, d))
}
const boxOf = (p) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i += 2) { b[0] = min(b[0], p[i]); b[1] = min(b[1], p[i + 1]); b[2] = max(b[2], p[i]); b[3] = max(b[3], p[i + 1]) } return b }
const near = (a, b, r) => a[0] - r < b[2] && b[0] - r < a[2] && a[1] - r < b[3] && b[1] - r < a[3]
// Between an outline (standing dx, dz from where it is) and a segment, or another outline.
function toLine(p, dx, dz, ax, az, bx, bz) {
  if (inside(p, ax - dx, az - dz)) return 0
  let d = Infinity
  for (let i = 0; i < p.length && d > 0; i += 2) { const j = (i + 2) % p.length; d = min(d, apart(p[i] + dx, p[i + 1] + dz, p[j] + dx, p[j + 1] + dz, ax, az, bx, bz)) }
  return d
}
export function between(p, dx, dz, q) {
  if (inside(q, p[0] + dx, p[1] + dz) || inside(p, q[0] - dx, q[1] - dz)) return 0
  let d = Infinity
  for (let i = 0; i < q.length && d > 0; i += 2) { const j = (i + 2) % q.length; d = min(d, toLine(p, dx, dz, q[i], q[i + 1], q[j], q[j + 1])) }
  return d
}

// The outline without what lies within `room` of a segment: straight cuts across the corner that faces it.
export function chamfer(p, list, room, keep = 0.7) {
  const area = (q) => { let a = 0; for (let i = 0; i < q.length; i += 2) { const j = (i + 2) % q.length; a += q[i] * q[j + 1] - q[j] * q[i + 1] } return abs(a) / 2 }
  let ring = [...p]
  for (let n = 0; n < 8; n++) {
    let best = room - 0.02, cut = null
    const point = (x, z, ax, az, bx, bz, house) => {
      const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? max(0, min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0
      const qx = ax + dx * t, qz = az + dz * t, d = hypot(x - qx, z - qz)
      if (d < best) { best = d; cut = house ? [qx, qz, x, z] : [x, z, qx, qz] }
    }
    for (const [ax, az, bx, bz] of list) {
      if (toLine(ring, 0, 0, ax, az, bx, bz) < 0.05) return null // on the road itself: no corner to cut
      for (let i = 0; i < ring.length; i += 2) {
        const j = (i + 2) % ring.length
        point(ring[i], ring[i + 1], ax, az, bx, bz, true)
        point(ax, az, ring[i], ring[i + 1], ring[j], ring[j + 1], false)
        point(bx, bz, ring[i], ring[i + 1], ring[j], ring[j + 1], false)
      }
    }
    if (!cut) return n && area(ring) < 0.99 * area(p) ? ring : null // a shaving is not worth it
    const [qx, qz, hx, hz] = cut, l = hypot(hx - qx, hz - qz), nx = (hx - qx) / l, nz = (hz - qz) / l
    const side = (i) => (ring[i] - qx) * nx + (ring[i + 1] - qz) * nz - room, next = []
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length, a = side(i), b = side(j)
      if (a >= 0) next.push(ring[i], ring[i + 1])
      if (a >= 0 !== b >= 0) { const t = a / (a - b); next.push(ring[i] + (ring[j] - ring[i]) * t, ring[i + 1] + (ring[j + 1] - ring[i + 1]) * t) }
    }
    ring = next
    if (ring.length < 6 || area(ring) < keep * area(p)) return null
  }
  return null
}

// Shifts for the houses of tile `id` that stand on the tar: [[row, dx, dz], ...] in metres. `pins` are
// points tied to a wall, `fences` the mapped walls near by, [ax, az, bx, bz].
export function shifts(city, id, { count, placed = {}, pins = [], fences = [], cuts = [] }) {
  const all = [], out = []
  for (const t of city.tiles.values()) t.buildings.forEach((b, i) => { if (!b.made && !b.cleared) all.push({ b, i, home: t.id === id, p: Float64Array.from(b.pts), box: boxOf(b.pts), done: false }) })
  // Only what lies near this tile's own buildings can matter to them.
  const zone = [Infinity, Infinity, -Infinity, -Infinity]
  for (const o of all) if (o.home) { zone[0] = min(zone[0], o.box[0]); zone[1] = min(zone[1], o.box[1]); zone[2] = max(zone[2], o.box[2]); zone[3] = max(zone[3], o.box[3]) }
  const roads = []
  for (const e of city.edges) {
    if (e.kind > 8 || e.flags & F.tunnel) continue
    for (let k = 0; k + 3 < e.pts.length; k += 2) { const s = [e.pts[k], e.pts[k + 1], e.pts[k + 2], e.pts[k + 3]], box = boxOf(s); if (near(box, zone, 30)) roads.push({ e, s, box, r: e.width / 2 }) }
  }
  // Sharp bends, each as the few metres of street through it.
  const bends = [], a = {}
  for (const e of city.edges) {
    if (e.kind > 7 || e.flags & F.tunnel || e.lift || e.len < 8 || !near(boxOf(e.pts), zone, 15)) continue
    let turning = 0
    for (let k = 0; k + 5 < e.pts.length; k += 2) {
      const t = Math.atan2(e.pts[k + 5] - e.pts[k + 3], e.pts[k + 4] - e.pts[k + 2]) - Math.atan2(e.pts[k + 3] - e.pts[k + 1], e.pts[k + 2] - e.pts[k])
      turning += abs(Math.atan2(sin(t), cos(t)))
    }
    if (turning < SHARP) continue
    const h = []
    for (let s = 0; s <= e.len; s += 2) { along(e, s, a); h.push([a.x, a.z, a.h]) }
    const sharp = h.map((_, i) => {
      const t = h[min(h.length - 1, i + 2)][2] - h[max(0, i - 2)][2]
      return abs(Math.atan2(sin(t), cos(t))) >= SHARP
    })
    // And the 4 m on either side, where a car still runs wide.
    for (let i = 1; i < h.length; i++) {
      if (!sharp.slice(max(0, i - 2), i + 3).some(Boolean)) continue
      const s = [h[i - 1][0], h[i - 1][1], h[i][0], h[i][1]]
      bends.push({ s, box: boxOf(s), r: 0 })
    }
  }
  const grid = new Map(), reach = (box, r, f) => { for (let i = floor((box[0] - r) / 40); i <= floor((box[2] + r) / 40); i++) for (let j = floor((box[1] - r) / 40); j <= floor((box[3] + r) / 40); j++) f(i * 65536 + j) }
  const at = (k) => { let c = grid.get(k); if (!c) grid.set(k, (c = { roads: [], bends: [], all: [] })); return c }
  for (const r of roads) reach(r.box, 0, (k) => at(k).roads.push(r))
  for (const b of bends) reach(b.box, 0, (k) => at(k).bends.push(b))
  for (const o of all) if (near(o.box, zone, 30)) reach(o.box, MOVE, (k) => at(k).all.push(o))
  const get = (box, r, what) => { const s = new Set(); reach(box, r, (k) => { for (const v of grid.get(k)?.[what] ?? []) if (near(box, v.box, r + (v.r ?? 0))) s.add(v) }); return [...s] }
  const onTar = (r) => r.e.kind <= 7 && !r.e.lift
  const free = (u) => u.home && u.i < count && placed[u.i] === undefined && !u.b.over && u.b.h <= 25 && !pins.some(([x, z]) => near(u.box, [x, z, x, z], 2.5))
  const jobs = []
  for (const o of all) {
    if (!o.home || o.i >= count || o.b.over || o.b.base > 2.5) continue
    let tar = false, line = false, flank = Infinity
    for (const r of get(o.box, KERB, 'roads')) if (onTar(r)) { const d = toLine(o.p, 0, 0, ...r.s); tar ||= d < r.r; line ||= d < min(LINE, r.r) }
    for (const b of get(o.box, BEND, 'bends')) flank = min(flank, toLine(o.p, 0, 0, ...b.s))
    if (tar || flank < BEND - 0.2) jobs.push({ o, tar, line, flank })
  }
  // A place for the group no further than `most`. full: clear of the tar, not just of the cars.
  const settle = (group, most, full, bend) => {
    const checks = group.map((u) => ({
      u,
      roads: [
        ...get(u.box, most + 1, 'roads').map((r) => {
          const now = toLine(u.p, 0, 0, ...r.s), want = onTar(r) ? r.r + KERB * 0.75 : min(r.r + 0.2, now)
          return { r, need: full ? want : min(want, max(PASS, now)) }
        }),
        ...get(u.box, most + BEND, 'bends').map((r) => ({ r, need: bend || min(BEND, toLine(u.p, 0, 0, ...r.s)) })),
      ],
      // A house of the next tile may be shifted too, towards this one: keep room for both.
      all: get(u.box, 2 * most + 1, 'all').filter((v) => !group.includes(v)).map((v) => {
        const now = between(u.p, 0, 0, v.p)
        return { v, need: now < 0.1 ? 0.05 : min(v.home ? 0.3 : most + 0.5, now) }
      }),
      fences: fences.filter((f) => near(u.box, boxOf(f), most + 1)).map((f) => ({ f, need: min(0.2, toLine(u.p, 0, 0, ...f)) })),
    }))
    const fits = (dx, dz) => checks.every(({ u, roads, all, fences }) => {
      const box = [u.box[0] + dx, u.box[1] + dz, u.box[2] + dx, u.box[3] + dz]
      return roads.every(({ r, need }) => !near(box, r.box, need) || toLine(u.p, dx, dz, ...r.s) >= need - 1e-3)
        && all.every(({ v, need }) => !near(box, v.box, need) || between(u.p, dx, dz, v.p) >= need - 1e-3)
        && fences.every(({ f, need }) => !near(box, boxOf(f), need) || toLine(u.p, dx, dz, ...f) >= need - 1e-3)
        && !city.inWater(box[0], box[1]) && !city.inWater(box[2], box[3]) && !city.inWater(box[0], box[3]) && !city.inWater(box[2], box[1])
    })
    for (let d = 0.2; d <= most + 1e-6; d += d < MOVE ? 0.2 : 0.4) for (let k = 0; k < 24; k++) {
      const dx = Math.round(cos((k * Math.PI) / 12) * d * 10) / 10, dz = Math.round(sin((k * Math.PI) / 12) * d * 10) / 10
      if (hypot(dx, dz) > most || !fits(dx, dz)) continue
      for (const u of group) {
        for (let i = 0; i < u.p.length; i += 2) { u.p[i] += dx; u.p[i + 1] += dz }
        u.box = boxOf(u.p)
        u.done = true
        reach(u.box, MOVE, (c) => at(c).all.push(u))
        out.push([u.i, dx, dz])
      }
      return true
    }
    return false
  }
  // Those in the driving line choose first.
  for (const { o, tar, line, flank } of jobs.sort((p, q) => q.line - p.line)) {
    if (o.done) continue
    // Parts that touch move as one.
    const group = [o]
    for (let k = 0; k < group.length && group.length <= 6; k++) for (const u of get(group[k].box, 0.1, 'all')) if (!group.includes(u) && between(group[k].p, 0, 0, u.p) < 0.1) group.push(u)
    const whole = group.length <= 6 && group.every((u) => free(u) && !u.done)
    if (whole && settle(group, MOVE, true, BEND)) continue
    if (flank < TIGHT) {
      if (whole && (settle(group, MOVE, true, TIGHT) || settle(group, FAR, true, TIGHT))) continue
    }
    if (flank < TIGHT + 0.15 && free(o) && !o.b.holes.length) {
      const ring = chamfer(o.p, get(o.box, BEND, 'bends').map((b) => b.s), TIGHT + 0.2)
      if (ring && !get(o.box, 0, 'roads').some((r) => onTar(r) && toLine(ring, 0, 0, ...r.s) < min(LINE, r.r) - 0.15)) {
        o.p = Float64Array.from(ring)
        o.done = true
        cuts.push([o.i, ring])
        continue
      }
    }
    if (whole && tar && settle(group, MOVE, true, 0)) continue
    if (whole && line && (settle(group, FAR, true, 0) || settle(group, FAR, false, 0))) continue
    // In the way, and its neighbours cannot come along: it leaves them.
    if (line && group.length > 1 && free(o)) settle([o], FAR, true, 0) || settle([o], FAR, false, 0)
  }
  return out
}

if (isMainThread && process.argv[1] && import.meta.url.endsWith('/road_widths.mjs') && process.argv[1].endsWith('road_widths.mjs')) {
  const parts = max(1, min(8, availableParallelism() - 2))
  const pass = async (stage) => {
    const found = {}
    await Promise.all(Array.from({ length: parts }, (_, part) => new Promise((done, fail) => {
      new Worker(new URL(import.meta.url), { workerData: { widths: true, stage, part, parts } }).on('message', (m) => { Object.assign(found, m); done() }).on('error', fail)
    })))
    return found
  }
  const rows = (found) => Object.keys(found).sort().map((id) => JSON.stringify(id) + ':' + JSON.stringify(found[id])).join(',\n')
  const sum = (found, per) => Object.values(found).reduce((n, v) => n + (v.length - 1) / per, 0)
  const save = (widths, nudges, cuts) => writeFileSync(new URL('../public/roadwidths.js', import.meta.url), `// Made by tools/road_widths.mjs from map pack ${manifest.stamp ?? ''}: narrower streets where houses stand close, and houses
// shifted off the tar, applied by City.add. Do not edit.
// Derived from OpenStreetMap, © OpenStreetMap contributors, ODbL 1.0.
// tile: [its number of streets, street, width dm, street, width dm, ...]
export const WIDTHS = {
${rows(widths)}
}
// tile: [its number of buildings, building, dm east, dm north, ...]
export const NUDGES = {
${rows(nudges)}
}
// tile: [its number of buildings, [building, its outline in dm from the tile corner], ...]
export const CUTS = {
${rows(cuts)}
}
`)
  const widths = await pass('widths')
  save(widths, {}, {}) // the second pass works on the streets as they are drawn
  const nudges = {}, cuts = {}
  for (const [id, { list, cut }] of Object.entries(await pass('houses'))) {
    if (list.length > 1) nudges[id] = list
    if (cut.length > 1) cuts[id] = cut
  }
  save(widths, nudges, cuts)
  console.log(sum(widths, 2) + ' streets narrowed, ' + sum(nudges, 3) + ' houses shifted, ' + sum(cuts, 1) + ' corners cut off')
} else if (workerData?.widths) {
  const { stage, part, parts } = workerData, MAP = new URL('../public/map/', import.meta.url), out = {}
  const raw = readFileSync(new URL('heights.bin', MAP))
  const terrain = new Terrain(manifest.heights, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
  const cache = new Map()
  const get = (x, y) => {
    const k = x + '_' + y
    if (!cache.has(k)) { if (cache.size > 300) cache.clear(); cache.set(k, tile(x, y)) }
    return cache.get(k)
  }
  const read = (name) => JSON.parse(readFileSync(new URL(name, MAP)))
  const pinned = new Map(), pin = (x, z) => { const k = floor(x / 500) + '_' + floor(-z / 500); pinned.has(k) ? pinned.get(k).push([x, z]) : pinned.set(k, [[x, z]]) }
  const walls = stage === 'houses' ? read('barriers.json').tiles : {}
  if (stage === 'houses') {
    for (const [k, list] of Object.entries(read('adsites.json').tiles)) { const [tx, ty] = k.split('_').map(Number); for (const s of list) pin(tx * 500 + s[1] / 10, -(ty * 500 + s[2] / 10)) }
    for (const [x, z] of read('boards.json').boards) pin(x, z)
    for (const name of ['shops.json', 'venues.json']) for (const [, x, z] of read(name).places) pin(x, z)
  }
  for (const id of Object.keys(read('tiles.idx.json'))) {
    const [tx, ty] = id.split('_').map(Number)
    if (((tx % parts) + parts) % parts !== part) continue
    const data = get(tx, ty)
    if (!data?.r?.some((r) => guessed(r[0], r[2]))) continue
    const city = new City(terrain)
    city.scenery = false
    if (stage === 'widths') city.widths = {} // measured against the widths in the pack
    city.nudges = {}
    city.cuts = {}
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const d = get(tx + i, ty + j); if (d) city.add(tx + i, ty + j, d) }
    const list = []
    if (stage === 'houses') {
      if (!data.b?.length) continue
      const pins = [], fences = []
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        pins.push(...(pinned.get((tx + i) + '_' + (ty + j)) ?? []))
        const ox = (tx + i) * 500, oy = (ty + j) * 500
        for (const [, , , p] of walls[(tx + i) + '_' + (ty + j)] ?? []) if (Array.isArray(p)) for (let k = 0; k + 3 < p.length; k += 2) fences.push([ox + p[k] / 10, -(oy + p[k + 1] / 10), ox + p[k + 2] / 10, -(oy + p[k + 3] / 10)])
      }
      const cuts = [], local = (v, k) => Math.round(10 * (k % 2 ? -v - ty * 500 : v - tx * 500))
      for (const [i, dx, dz] of shifts(city, id, { count: data.b.length, placed: FIXES[id]?.b, pins, fences, cuts })) list.push(i, Math.round(dx * 10), Math.round(-dz * 10))
      if (list.length || cuts.length) out[id] = { list: [data.b.length, ...list], cut: [data.b.length, ...cuts.map(([i, ring]) => [i, ring.map(local)]).filter(([i, ring]) => String(ring) !== String(data.b[i][5]))] }
      continue
    }
    for (const e of city.tiles.get(id).edges) {
      if (e.lift || !guessed(e.kind, e.flags)) continue
      const gap = room(city, e)
      if (gap >= e.width / 2 + KERB) continue
      const w = Math.round(10 * max(least(e.kind, e.flags), 2 * (gap - KERB)))
      if (w < e.width * 10 - 0.5) list.push(e.way, w)
    }
    if (list.length) out[id] = [data.r.length, ...list]
  }
  parentPort.postMessage(out)
}
