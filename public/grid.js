// Load-shedding as Jozi lives with it: not the whole province in the dark at once, but block by block, on a table you
// can look up and plan around. Every suburb belongs to one of twelve blocks. In each two-hour slot as many blocks are
// off as the stage says, and in a day every block is off for as many slots: stage 2 is four hours a day, stage 6 is
// twelve. Pure logic: the world asks litAt(x, z), gridlife.js does the talking.
//
//   const grid = createGrid(storage, { now, date, mode, places, random })
//     now()    hours since day 0 (worldclock.js total)      date()   the calendar the seasons come from
//     mode()   the switch in the menu: 'auto', 'off', or a stage that is held, '2' '4' '6'
//     places   the map's places, [name, kind, x, y] with y to the north (index.json)
//   grid.blockAt(x, z)     0 to 11     grid.suburbAt(x, z)   the name that decides it
//   grid.off(b, at)        is block b without power then     grid.outage(b, at)   { from, to, why } or null
//   grid.next(b, at)       the next time it goes off, as outage() has it, or null for the next two days
//   grid.table(b, day)     that day's hours without power, [[from, to]], 0 to 24
//   grid.stage, grid.coming { stage, at } once the next change is announced
//   grid.cut(b, hours)     a cable is gone: off from now for so long        grid.stretch(b, hours)  off for longer
//   grid.restore(b)        the power is back before its time, until this outage would have ended anyway
//   grid.real(b)           a true outage: neither the switch nor a story made it. Only that pays extra
//   grid.tick(b)           now and then: moves the stage on, and says what is news to somebody in block b
//   grid.save()
import { season } from './rhythm.js'

export const GRID_KEY = 'need-for-kassie:grid:1'
export const BLOCKS = 12, SLOT = 2, SLOTS = 24 / SLOT
export const STAGES = [0, 2, 4, 6]
export const TURNS = [5, 16] // the hours at which the stage may change
export const AHEAD = 1 // hours before a change at which it is announced
export const SOON = 10 / 60 // hours before the block goes off at which the phone says so
export const LONGEST = 6 // hours: no cut lasts longer, however often it is cut
const SALT = 19817 // deals the map's suburbs out evenly, and gives Newtown, where everybody starts, an evening outage
const EPS = 1e-6
const { floor, min, max, hypot, imul, abs } = Math
const mod = (a, n) => ((a % n) + n) % n

// The table itself. For any slot of any day it takes exactly `stage` blocks, and any block exactly `stage` slots a day.
export const scheduled = (stage, slot, block, day) => mod(slot * 5 + block * 7 + day * 3, BLOCKS) < stage

export function blockOf(name) {
  let h = (2166136261 ^ SALT) >>> 0
  for (let i = 0; i < name.length; i++) h = imul(h ^ name.charCodeAt(i), 16777619) >>> 0
  h ^= h >>> 15
  h = imul(h, 2246822519) >>> 0
  return ((h ^ (h >>> 13)) >>> 0) % BLOCKS
}

// Which suburb a point belongs to: the nearest one on the map, however far.
export function createSuburbs(places = [], cell = 2000) {
  const cells = new Map(), key = (i, j) => i * 100003 + j
  for (const [name, , x, y] of places) {
    if (!name) continue
    const k = key(floor(x / cell), floor(-y / cell))
    if (!cells.has(k)) cells.set(k, [])
    cells.get(k).push({ name, x, z: -y, block: blockOf(name) })
  }
  return (x, z) => {
    const ci = floor(x / cell), cj = floor(z / cell)
    let best = null, near = Infinity
    for (let r = 0; r < 24 && (r - 1) * cell < near; r++)
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j += abs(i) === r ? 1 : max(1, 2 * r))
        for (const p of cells.get(key(ci + i, cj + j)) ?? []) { const d = hypot(p.x - x, p.z - z); if (d < near) { near = d; best = p } }
    return best
  }
}

// How a place keeps going without power: 'mains' (it has it), 'generator', 'candle' (half of what it sells, a fifth
// dearer) or 'shut'. A place has a generator or has none: it is the same one every night.
const WITHOUT = { club: [0.7, 'shut'], strip: [0.7, 'shut'], parlour: [0.6, 'shut'], pub: [0.55, 'candle'], tavern: [0.5, 'candle'], liquor: [0.5, 'shut'], spaza: [0.4, 'candle'], cannabis: [0.3, 'candle'], market: [0.2, 'candle'] }
export const CANDLE = { stock: 0.5, dearer: 0.2 }
export function trading(kind, x, z, lit) {
  if (lit || !WITHOUT[kind]) return 'mains'
  const [share, other] = WITHOUT[kind], h = imul(floor(x) ^ 0x5bd1, 73856093) ^ imul(floor(z) ^ 0x1e35, 19349663)
  return ((imul(h ^ (h >>> 13), 2246822519) >>> 8) % 1000) / 1000 < share ? 'generator' : other
}

// How often each stage comes, by season: the winter evenings are the worst. The stage of the moment is likely to stay
// near where it is.
const ODDS = { summer: [4, 4, 1.4, 0.3], autumn: [3, 4, 2, 0.6], winter: [1.4, 3.5, 3.4, 1.6], spring: [3, 4, 2, 0.6] }
export function drawStage(was, date, evening, random) {
  const odds = ODDS[season(date)].map((w, i) => w * (evening && i > 1 ? 1.4 : 1) * [1, 0.8, 0.35, 0.12][abs(i - STAGES.indexOf(was))])
  let r = random() * odds.reduce((a, b) => a + b, 0)
  for (let i = 0; i < odds.length; i++) if ((r -= odds[i]) < 0) return STAGES[i]
  return STAGES[0]
}
// The stretch between two turns that an hour falls in: [from, to].
export function period(at) {
  const day = floor(at / 24), h = at - day * 24
  return h < TURNS[0] ? [day * 24 - 24 + TURNS[1], day * 24 + TURNS[0]] : h < TURNS[1] ? [day * 24 + TURNS[0], day * 24 + TURNS[1]] : [day * 24 + TURNS[1], day * 24 + 24 + TURNS[0]]
}

export const clock = (h) => String(floor(mod(h + EPS, 24))).padStart(2, '0') + ':' + String(floor(mod(h + EPS, 1) * 60)).padStart(2, '0')

// Arterial importance score for deploying dynamic load-shedding pointsmen to the busiest dark intersections.
export function arterialScore(node) {
  if (!node?.signal || !node.edges || node.edges.length < 3) return 0
  let bestKind = 99, totalWidth = 0, liveArms = 0
  for (const e of node.edges) {
    if (e.dead || e.kind > 8) continue
    liveArms++
    if (e.kind < bestKind) bestKind = e.kind
    totalWidth += e.width ?? 7
  }
  if (liveArms < 3) return 0
  const classWeight = bestKind <= 2 ? 40 : bestKind === 3 ? 28 : bestKind === 4 ? 18 : 6
  return classWeight + totalWidth + liveArms * 3
}

// Pick up to maxNodes busiest dark signalised arterials for dynamic KSS pointsmen deployment.
export function selectMajorDarkNodes(nodes, isOff, { maxNodes = 8, from = null, reach = 420 } = {}) {
  if (!nodes || typeof isOff !== 'function' || maxNodes <= 0) return []
  const picked = []
  for (const n of nodes) {
    if (!n?.signal) continue
    const score = arterialScore(n)
    if (score <= 0) continue
    let dist = 0
    if (from) {
      dist = hypot(n.x - from.x, n.z - from.z)
      if (dist > reach) continue
    }
    if (!isOff(n)) continue
    picked.push({ node: n, score, dist })
  }
  picked.sort((a, b) => (b.score - a.score) || (a.dist - b.dist))
  return picked.slice(0, maxNodes).map((p) => p.node)
}

export function createGrid(storage, { now = () => 0, date = () => new Date(), mode = () => 'auto', places = [], random = Math.random } = {}) {
  const find = createSuburbs(places)
  let stage = 2, until = period(now())[1], coming = null, cuts = {}, saved = {}, rests = {}, since = {}
  const told = new Set()
  let was = null // what tick() last knew: { block, off }
  try {
    const s = JSON.parse(storage?.getItem(GRID_KEY) ?? 'null')
    if (s && typeof s === 'object') {
      if (STAGES.includes(s.stage)) stage = s.stage
      if (Number.isFinite(s.until)) until = s.until
      if (STAGES.includes(s.coming)) coming = s.coming
      const list = (o, longest) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([b, t]) => /^\d+$/.test(b) && b < BLOCKS && Number.isFinite(t) && t > now() && t <= now() + longest))
      cuts = list(s.cuts, LONGEST)
      saved = list(s.saved, 24)
      // When each cut and each repair began: what the day's table showed before it still happened.
      for (const [k, t] of Object.entries(s.since && typeof s.since === 'object' ? s.since : {})) if (/^[cs]\d+$/.test(k) && Number.isFinite(t) && t <= now()) since[k] = t
      rests = Object.fromEntries(Object.entries(s.rests && typeof s.rests === 'object' ? s.rests : {}).filter(([, t]) => Number.isFinite(t) && t > now() && t <= now() + 48).slice(0, 60))
    }
  } catch {}
  function save() {
    try { storage?.setItem(GRID_KEY, JSON.stringify({ stage, until, coming, cuts, saved, rests, since })) } catch {}
  }
  const held = () => { const m = mode(); return m === 'auto' ? null : m === 'off' ? 0 : STAGES.includes(Number(m)) ? Number(m) : null }
  const stageAt = (at) => held() ?? (at < until - EPS ? stage : coming ?? stage)
  const planned = (b, at) => { const day = floor(at / 24); return scheduled(stageAt(at), floor((at - day * 24) / SLOT), b, day) }
  function why(b, at) {
    if (held() === 0) return ''
    if (saved[b] > at && at >= (since['s' + b] ?? 0)) return ''
    return cuts[b] > at && at >= (since['c' + b] ?? 0) ? 'cable' : planned(b, at) ? 'schedule' : ''
  }
  const off = (b, at = now()) => why(b, at + EPS) !== ''
  // The next moment at which anything about a block can change.
  function edge(b, at) {
    let t = (floor((at + EPS) / SLOT) + 1) * SLOT
    for (const e of [until, cuts[b], saved[b], since['c' + b], since['s' + b]]) if (e > at + EPS && e < t) t = e
    return t
  }
  function outage(b, at = now()) {
    if (!off(b, at)) return null
    let to = at
    while (off(b, to) && to < at + 48) to = edge(b, to)
    // Back to where it began: the slots before this one, as far as the table goes.
    let from = floor((at + EPS) / SLOT) * SLOT
    while (from > at - 12 && planned(b, from - SLOT + EPS)) from -= SLOT
    return { from, to, why: why(b, at + EPS) }
  }
  function next(b, at = now(), within = 48) {
    let t = at
    while (off(b, t) && t < at + within) t = edge(b, t)
    if (off(b, t) || t > at + within) return null
    while (!off(b, t)) { t = edge(b, t); if (t > at + within) return null }
    return { ...outage(b, t), from: t }
  }
  function table(b, day = floor(now() / 24)) {
    const rows = [], end = day * 24 + 24
    for (let t = day * 24; t < end - EPS;) {
      const to = min(end, edge(b, t))
      if (off(b, t)) { const last = rows.at(-1); if (last && abs(last[1] - (t - day * 24)) < EPS) last[1] = to - day * 24; else rows.push([t - day * 24, to - day * 24]) }
      t = to
    }
    return rows
  }
  function drop() {
    const t = now()
    for (const o of [cuts, saved, rests]) for (const b of Object.keys(o)) if (o[b] <= t) delete o[b]
  }
  const grid = {
    blockAt: (x, z) => find(x, z)?.block ?? 0,
    suburbAt: (x, z) => find(x, z)?.name ?? '',
    off, outage, next, table, save,
    get stage() { return stageAt(now()) },
    get coming() { return held() === null && coming !== null ? { stage: coming, at: until } : null },
    get until() { return until },
    real: (b) => held() === null && off(b),
    cut(b, hours = SLOT) {
      const t = now()
      drop()
      delete saved[b]
      if (!cuts[b]) since['c' + b] = t
      cuts[b] = min(t + LONGEST, max(cuts[b] ?? 0, t + hours))
      save()
      return cuts[b]
    },
    stretch(b, hours = SLOT) { return grid.cut(b, (outage(b)?.to ?? now()) - now() + hours) },
    restore(b) {
      const o = outage(b)
      if (!o) return false
      if (cuts[b]) cuts[b] = now()
      saved[b] = min(o.to, now() + 23)
      since['s' + b] = now()
      save()
      return true
    },
    // Work that was done here and is not there again for so many hours (gridlife.js): hours left, 0 when it is.
    resting: (id) => max(0, (rests[id] ?? 0) - now()),
    rest(id, hours) { drop(); rests[id] = now() + hours; save() },
    darkBlocks(at = now()) {
      const out = []
      for (let b = 0; b < BLOCKS; b++) if (off(b, at)) out.push(b)
      return out
    },
    cutBlocks(at = now()) {
      const out = []
      for (let b = 0; b < BLOCKS; b++) if (cuts[b] > at && !(saved[b] > at && at >= (since['s' + b] ?? 0))) out.push(b)
      return out
    },
    // Active repair/restoration countdown progress for powermap.js bars.
    repairStatus(b, at = now()) {
      const o = outage(b, at)
      if (!o) return null
      const start = o.why === 'cable' && Number.isFinite(since['c' + b]) ? since['c' + b] : o.from
      const total = max(0.25, o.to - start)
      const remaining = max(0, o.to - at)
      const progress = max(0, min(1, 1 - remaining / total))
      return { active: true, block: b, why: o.why, from: start, to: o.to, remaining, total, progress }
    },
    // Busiest dark signalised arterial nodes for dynamic pointsmen deployment during Stage 2-6 or cable cuts.
    majorDarkNodes(nodes, opts = {}) {
      if (held() === 0) return []
      return selectMajorDarkNodes(nodes, (n) => off(n.block ?? grid.blockAt(n.x, n.z)), opts)
    },
    tick(b) {
      const t = now(), news = []
      let changed = false
      // The clock was put back, or another profile's save has a turn far ahead: the turn is the next one there is.
      if (until - t > 13 + EPS) { until = period(t)[1]; coming = null; changed = true }
      while (t >= until - EPS) {
        const old = stage, [, to] = period(until + EPS)
        stage = coming ?? drawStage(stage, date(), until % 24 > 12, random)
        coming = null
        until = to
        changed = true
        if (t < until && stage !== old && held() === null) news.push({ name: 'stage', stage, was: old })
      }
      if (coming === null && until - t <= AHEAD) {
        coming = drawStage(stage, date(), until % 24 > 12, random)
        changed = true
        if (coming !== stage && held() === null) news.push({ name: 'coming', stage: coming, was: stage, at: until })
      }
      const dark = off(b), n = dark ? null : next(b, t, 1)
      if (n && n.from - t <= SOON && !told.has(b + ':' + n.from.toFixed(2))) {
        told.add(b + ':' + n.from.toFixed(2))
        news.push({ name: 'soon', block: b, from: n.from, to: n.to })
      }
      if (was && (was.off !== dark || was.block !== b)) news.push({ name: dark ? 'off' : 'on', block: b, moved: was.block !== b, same: was.off === dark, ...(dark && outage(b)) })
      was = { block: b, off: dark }
      if (changed) { drop(); save() }
      return news
    },
  }
  return grid
}
