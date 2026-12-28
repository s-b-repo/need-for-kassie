// The best run of a course, kept as a ghost to race against. Five times a second where the car was, to a tenth of a
// metre and a degree, six letters each: about four kilobytes for a town course. Pure: raceday.js records and draws.
//
//   const rec = createRecorder()           rec.add(t, x, z, h) every frame of the run, t from 0
//   rec.pack()                             { n, x, z, data }: what is stored
//   const run = unpack(packed)             run.at(t) gives { x, z, h }; run.n samples; null when it is damaged
//   distances(run, locate)                 how far along the course it was at every sample (never backwards)
//   passedAt(dist, s)                      the second at which the ghost came past s, or null once it is home
//
//   const store = createGhosts(storage)    saved under GHOSTS_KEY; at most MOST_BYTES, the oldest run goes first
//   store.keep(id, { time, gates, metres, vehicle, at }, rec)   true when it was kept (LONGEST metres at most)
//   store.get(id, { gates, metres })       the run on this layout, or null: a course that was changed has none
//   store.drop(id)    store.has(id)        store.bytes

export const GHOSTS_KEY = 'need-for-kassie:ghosts:1'
export const RATE = 5 // samples a second
export const MOST_BYTES = 120 * 1024
export const LONGEST = 20000 // metres of course; longer ones are for the clock alone
const MOST_SAMPLES = RATE * 60 * 30
const { round, floor, min, max, abs, PI } = Math

// Every printable letter that JSON writes as it is: 91 of them, so two hold 8281 values.
const LETTERS = Array.from({ length: 92 }, (_, i) => String.fromCharCode(35 + i)).filter((c) => c !== '\\'), N = LETTERS.length, HALF = (N * N) >> 1
const VALUE = new Map(LETTERS.map((c, i) => [c, i]))
const two = (v) => LETTERS[floor(v / N)] + LETTERS[v % N]
const back = (s, i) => { const a = VALUE.get(s[i]), b = VALUE.get(s[i + 1]); return a === undefined || b === undefined ? null : a * N + b }
const wrap = (a) => a - 2 * PI * round(a / (2 * PI))
const degrees = (h) => ((round((h * 180) / PI) % 360) + 360) % 360

export function createRecorder() {
  const xs = [], zs = [], hs = []
  let last = null
  return {
    get n() { return xs.length },
    // Frames do not fall on fifths of a second: the place at the fifth is worked out between two of them.
    add(t, x, z, h) {
      if (!last) { last = { t: 0, x, z, h }; xs.push(x); zs.push(z); hs.push(h) }
      while (xs.length <= t * RATE + 1e-9 && xs.length < MOST_SAMPLES) {
        const at = xs.length / RATE, k = t > last.t ? min(1, max(0, (at - last.t) / (t - last.t))) : 1
        xs.push(last.x + (x - last.x) * k); zs.push(last.z + (z - last.z) * k); hs.push(last.h + wrap(h - last.h) * k)
      }
      last.t = t; last.x = x; last.z = z; last.h = h
    },
    pack() {
      let px = round((xs[0] ?? 0) * 10), pz = round((zs[0] ?? 0) * 10), data = ''
      const out = { n: xs.length, x: px, z: pz }
      for (let i = 0; i < xs.length; i++) {
        // Steps between rounded places, so the rounding never adds up. A jump too far for two letters (the car was
        // put back on the road) is taken in as many samples as it needs.
        const dx = max(-HALF, min(HALF, round(xs[i] * 10) - px)), dz = max(-HALF, min(HALF, round(zs[i] * 10) - pz))
        px += dx; pz += dz
        data += two(dx + HALF) + two(dz + HALF) + two(degrees(hs[i]))
      }
      return { ...out, data }
    },
  }
}

export function unpack(p) {
  if (!p || typeof p.data !== 'string' || !(p.n > 1) || p.data.length !== p.n * 6 || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return null
  const n = p.n, xs = new Float64Array(n), zs = new Float64Array(n), hs = new Float64Array(n)
  let x = p.x, z = p.z
  for (let i = 0; i < n; i++) {
    const a = back(p.data, i * 6), b = back(p.data, i * 6 + 2), c = back(p.data, i * 6 + 4)
    if (a === null || b === null || c === null) return null
    xs[i] = (x += a - HALF) / 10
    zs[i] = (z += b - HALF) / 10
    hs[i] = (c * PI) / 180
  }
  const spot = { x: 0, z: 0, h: 0 }
  return {
    n, xs, zs, hs,
    // One object, filled again every time: this is asked every frame.
    at(t) {
      const f = min(n - 1, max(0, t * RATE)), i = min(n - 2, floor(f)), k = f - i
      spot.x = xs[i] + (xs[i + 1] - xs[i]) * k
      spot.z = zs[i] + (zs[i + 1] - zs[i]) * k
      spot.h = hs[i] + wrap(hs[i + 1] - hs[i]) * k
      return spot
    },
  }
}

export function distances(run, locate) {
  const out = new Float64Array(run.n)
  let s = 0
  for (let i = 0; i < run.n; i++) out[i] = s = max(s, locate(run.xs[i], run.zs[i], s))
  return out
}
export function passedAt(dist, s) {
  let a = 0, b = dist.length - 1
  if (s <= dist[0]) return 0
  if (s > dist[b]) return null
  while (b - a > 1) { const m = (a + b) >> 1; if (dist[m] < s) a = m; else b = m }
  return (a + (s - dist[a]) / max(1e-6, dist[b] - dist[a])) / RATE
}

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }
const same = (a, b) => a.gates === b.gates && abs(a.metres - b.metres) <= b.metres * 0.01

export function createGhosts(storage = memory(), { most = MOST_BYTES } = {}) {
  const runs = new Map()
  try {
    const s = JSON.parse(storage.getItem(GHOSTS_KEY) ?? 'null')
    for (const [id, r] of Object.entries(s?.runs ?? {})) if (r && r.time > 0 && r.gates > 0 && r.metres > 0 && unpack(r)) runs.set(id, r)
  } catch {}
  const text = () => JSON.stringify({ version: 1, runs: Object.fromEntries(runs) })
  function save() {
    // The oldest go first, and when the browser has no room at all for the newest either, it stays for this drive.
    for (;;) {
      const s = text()
      if (s.length <= most || runs.size <= 1) {
        try { storage.setItem(GHOSTS_KEY, s); return true } catch { if (runs.size <= 1) return false }
      }
      let old = null
      for (const [id, r] of runs) if (old === null || (r.at ?? 0) < (runs.get(old).at ?? 0)) old = id
      runs.delete(old)
    }
  }
  return {
    get bytes() { return text().length },
    get ids() { return [...runs.keys()] },
    has: (id) => runs.has(id),
    get(id, like) {
      const r = runs.get(id)
      if (!r || (like && !same(r, like))) return null
      return { time: r.time, vehicle: r.vehicle, at: r.at, run: unpack(r) }
    },
    keep(id, { time, gates, metres, vehicle = 0, at = 0 }, rec) {
      if (!(time > 0) || metres > LONGEST || rec.n < 10) return false
      runs.delete(id)
      runs.set(id, { time, gates, metres: round(metres), vehicle, at, ...rec.pack() })
      save()
      return runs.has(id)
    },
    drop(id) { if (runs.delete(id)) save() },
  }
}
