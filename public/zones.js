// Drift zones and speed zones on real streets (public/map/zones.json, built by tools/zones.mjs). Drive into a
// zone's start the right way and it begins: a drift zone counts drift points to its end, a speed zone times
// the run and scores the average speed. One to three stars against the zone's par, personal bests kept.
// Leave the road for more than a moment, or turn back, and the run is abandoned. Pure logic.
//
//   const zones = createZones(await (await fetch('/map/zones.json')).json(), localStorage)
//   zones.frame(dt, car)  ->  news[]    car: { x, z, heading (rad; forward is (sin h, -cos h)), speed (m/s),
//                                        slip (rad between heading and travel), air (true off the ground) }
//   zones.event('crash', { strength })  a hard hit halves a drift zone's points so far
//   zones.cancel()                      a race, a bust or a story drive began: abandon quietly
//   zones.state    { active: { id, name, kind, progress 0..1, score, stars, par, time } | null,
//                    near: [{ id, name, kind, distance, x, z, heading }] the closest three starts within 600 m }
//   zones.bests    { id: { score, stars } }
//   zones.list     every zone, with its par, best and stars
//
// News: { type: 'zone-start', id, name, kind, par, best }
//       { type: 'zone-done', id, name, kind, score, stars, par, best (a new best), previous, reward, threeStars }
//       { type: 'zone-fail', id, name, reason: 'left' | 'back' }
//       { type: 'zone-hit', id, lost }
// score is drift points for a drift zone and the average km/h for a speed zone. reward is cash for stars
// newly earned (REWARD each) and a new best (BEST). threeStars counts the zones that now hold three stars.
export const START = 15 // m from the start line that begins a run
export const FACING = Math.PI / 3 // the car must point within 60° of the zone's way
export const CORRIDOR = 30 // m either side of the line
export const GRACE = 1.2 // s off the line before the run is abandoned
export const REWARD = 300, BEST = 100
export const GHOST_STEP = 0.25 // s between recorded best-ghost trace samples
export const GHOST_MAX_SAMPLES = 120
export const CLASS_PAR_SCALE = {
  speed: { D: 0.84, C: 0.92, B: 1.0, A: 1.1, S: 1.2 },
  drift: { D: 0.85, C: 0.92, B: 1.0, A: 1.08, S: 1.16 },
}
const KEY = 'need-for-kassie:zones:1'
const { hypot, abs, min, max, atan2, PI, floor, round } = Math

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const wrap = (a) => ((a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI

// Drift points a second: the angle (to 2.5 times the threshold) times the speed, as hustle.js judges a drift.
export function driftRate(speed, slip, air) {
  if (air || speed < 11 || abs(slip) < 0.26) return 0
  return 100 * min(2.5, abs(slip) / 0.26) * (speed / 20)
}
export const starsFor = (score, par) => par.filter((p) => score >= p).length

// Class-relative target par for D..S builds (keeps D-class achievable and S-class challenging).
export function parForClass(par, kind = 'speed', klass = 'B') {
  if (!Array.isArray(par) || !par.length) return []
  const scale = CLASS_PAR_SCALE[kind]?.[klass] ?? 1
  const step = kind === 'drift' ? 50 : 5
  const out = par.map((p) => max(step, round((p * scale) / step) * step))
  for (let i = 1; i < out.length; i++) if (out[i] <= out[i - 1]) out[i] = out[i - 1] + step
  return out
}
export const starsForClass = (score, par, kind = 'speed', klass = 'B') => starsFor(score, parForClass(par, kind, klass))

function sampleGhostAt(samples, time) {
  if (!Array.isArray(samples) || !samples.length) return null
  const t = max(0, Number(time) || 0)
  if (t <= samples[0][0]) {
    const [ts, x, z, h, s, score] = samples[0]
    return { t: ts, x, z, h, s, score }
  }
  const last = samples[samples.length - 1]
  if (t >= last[0]) {
    const [ts, x, z, h, s, score] = last
    return { t: ts, x, z, h, s, score }
  }
  let lo = 0, hi = samples.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (samples[mid][0] <= t) lo = mid
    else hi = mid
  }
  const a = samples[lo], b = samples[hi]
  const u = (t - a[0]) / max(1e-6, b[0] - a[0])
  return {
    t,
    x: a[1] + (b[1] - a[1]) * u,
    z: a[2] + (b[2] - a[2]) * u,
    h: a[3] + wrap(b[3] - a[3]) * u,
    s: a[4] + (b[4] - a[4]) * u,
    score: round(a[5] + (b[5] - a[5]) * u),
  }
}

export function createZones(data, storage = memory()) {
  const zones = (data?.zones ?? []).filter((z) => Array.isArray(z.path) && z.path.length >= 4).map((z) => {
    const n = z.path.length / 2, cum = new Float64Array(n)
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + hypot(z.path[2 * i] - z.path[2 * i - 2], z.path[2 * i + 1] - z.path[2 * i - 1])
    const h = atan2(z.path[2] - z.path[0], -(z.path[3] - z.path[1]))
    return { ...z, n, cum, len: cum[n - 1], start: [z.path[0], z.path[1]], h }
  })
  const byId = new Map(zones.map((z) => [z.id, z]))
  let bests = {}
  try { bests = JSON.parse(storage.getItem(KEY) ?? '{}') ?? {} } catch {}
  if (typeof bests !== 'object' || Array.isArray(bests)) bests = {} // a save from something else
  const save = () => { try { storage.setItem(KEY, JSON.stringify(bests)) } catch {} }
  let run = null, near = []

  // Where the car is along a zone: the nearest segment within a window ahead of and behind the last one.
  function locate(z, x, y, from) {
    let best = Infinity, s = 0, seg = from
    for (let i = max(0, from - 25); i < min(z.n - 1, from + 40); i++) {
      const ax = z.path[2 * i], az = z.path[2 * i + 1], dx = z.path[2 * i + 2] - ax, dz = z.path[2 * i + 3] - az
      const l2 = dx * dx + dz * dz || 1, t = max(0, min(1, ((x - ax) * dx + (y - az) * dz) / l2))
      const d = hypot(x - ax - dx * t, y - az - dz * t)
      if (d < best) { best = d; s = z.cum[i] + t * Math.sqrt(l2); seg = i }
    }
    return { d: best, s, seg }
  }
  const threeStars = () => Object.values(bests).filter((b) => b.stars >= 3).length
  const liveScore = (r) => (r.zone.kind === 'drift' ? round(r.points) : r.time > 0.5 ? round((r.s / r.time) * 3.6) : 0)

  function ghostSnapshot(id, time, curScore, curS) {
    const g = bests[id]?.ghost
    if (!Array.isArray(g) || !g.length) return null
    const pt = sampleGhostAt(g, time)
    if (!pt) return null
    const deltaS = round((curS - pt.s) * 10) / 10
    const deltaScore = round(curScore - pt.score)
    return { ...pt, deltaS, deltaScore, ahead: deltaS >= 0 }
  }

  function frame(dt, car = {}) {
    const out = []
    if (!(dt > 0)) return out
    const { x = 0, z = 0, heading = 0, speed = 0, klass = null } = car
    if (!run) {
      near = []
      for (const zone of zones) {
        const d = hypot(x - zone.start[0], z - zone.start[1])
        if (d < 600) near.push({ id: zone.id, name: zone.name, kind: zone.kind, distance: d, x: zone.start[0], z: zone.start[1], heading: zone.h })
        if (d <= START && speed > 3 && abs(wrap(heading - zone.h)) <= FACING) {
          const classPar = klass ? parForClass(zone.par, zone.kind, klass) : null
          run = { zone, klass, classPar, s: 0, seg: 0, off: 0, time: 0, points: 0, nextGhostAt: 0, samples: [] }
          out.push({
            type: 'zone-start', id: zone.id, name: zone.name, kind: zone.kind, par: zone.par,
            best: bests[zone.id]?.score ?? null,
            ...(klass ? { klass, classPar } : {}),
            hasGhost: Array.isArray(bests[zone.id]?.ghost) && bests[zone.id].ghost.length > 0,
          })
          break
        }
      }
      near.sort((a, b) => a.distance - b.distance)
      near = near.slice(0, 3)
      return out
    }
    const zone = run.zone
    const p = locate(zone, x, z, run.seg)
    // The clock starts at the line, not where the run was armed just before it.
    if (run.s > 0 || p.s > 0) run.time += dt
    if (p.d > CORRIDOR) {
      run.off += dt
      if (run.off > GRACE) return fail('left', out)
    } else run.off = 0
    if (p.s < run.s - 30) return fail('back', out)
    if (p.d <= CORRIDOR) { run.s = max(run.s, p.s); run.seg = p.seg }
    if (zone.kind === 'drift') run.points += driftRate(speed, car.slip ?? 0, car.air) * dt
    if (run.time >= run.nextGhostAt && run.samples.length < GHOST_MAX_SAMPLES) {
      run.nextGhostAt = run.time + GHOST_STEP
      run.samples.push([round(run.time * 100) / 100, round(x * 10) / 10, round(z * 10) / 10, round(heading * 1000) / 1000, round(run.s * 10) / 10, liveScore(run)])
    }
    if (run.s >= zone.len - 8) {
      const score = zone.kind === 'drift' ? round(run.points) : round((run.s / max(run.time, 0.1)) * 3.6)
      const stars = starsFor(score, zone.par)
      const classStars = run.classPar ? starsFor(score, run.classPar) : null
      const prev = bests[zone.id] ?? null
      const better = !prev || score > prev.score
      const reward = REWARD * max(0, stars - (prev?.stars ?? 0)) + (better && prev ? BEST : 0)
      const beatGhost = Boolean(prev && Array.isArray(prev.ghost) && score > prev.score)
      const finalSample = [round(run.time * 100) / 100, round(x * 10) / 10, round(z * 10) / 10, round(heading * 1000) / 1000, round(run.s * 10) / 10, score]
      const trace = run.samples.length < GHOST_MAX_SAMPLES ? [...run.samples, finalSample] : [...run.samples.slice(0, GHOST_MAX_SAMPLES - 1), finalSample]
      const byClass = { ...(prev?.byClass ?? {}) }
      if (run.klass) {
        const oldC = byClass[run.klass]
        if (!oldC || score > oldC.score) byClass[run.klass] = { score, stars: max(classStars ?? 0, oldC?.stars ?? 0) }
      }
      if (better) {
        bests[zone.id] = {
          score,
          stars: max(stars, prev?.stars ?? 0),
          time: round(run.time * 100) / 100,
          ghost: trace,
          ...(Object.keys(byClass).length ? { byClass } : {}),
        }
      } else if (run.klass && Object.keys(byClass).length) {
        bests[zone.id] = { ...prev, byClass }
      }
      save()
      out.push({
        type: 'zone-done', id: zone.id, name: zone.name, kind: zone.kind, score, stars, par: zone.par,
        best: better, previous: prev?.score ?? null, reward, threeStars: threeStars(), beatGhost,
        ...(run.klass ? { klass: run.klass, classPar: run.classPar, classStars } : {}),
      })
      run = null
    }
    return out
  }
  function fail(reason, out) {
    out.push({ type: 'zone-fail', id: run.zone.id, name: run.zone.name, reason })
    run = null
    return out
  }

  return {
    frame,
    event(kind, detail = {}) {
      if (kind === 'crash' && run?.zone.kind === 'drift' && (+detail.strength || 0) >= 4 && run.points > 0) {
        const lost = round(run.points / 2)
        run.points -= lost
        return [{ type: 'zone-hit', id: run.zone.id, lost }]
      }
      return []
    },
    cancel() { run = null },
    parFor(id, klass = 'B') {
      const z = byId.get(id)
      return z ? parForClass(z.par, z.kind, klass) : null
    },
    classBest(id, klass) {
      return bests[id]?.byClass?.[klass] ?? null
    },
    ghost(id) {
      const b = bests[id]
      if (!b || !Array.isArray(b.ghost) || !b.ghost.length) return null
      return { score: b.score, time: b.time ?? b.ghost.at(-1)[0], samples: b.ghost.map((row) => row.slice()) }
    },
    ghostAt(id, time) {
      return sampleGhostAt(bests[id]?.ghost, time)
    },
    get state() {
      if (!run) return { active: null, near }
      const z = run.zone
      const score = liveScore(run)
      return {
        active: {
          id: z.id, name: z.name, kind: z.kind, progress: min(1, run.s / z.len), score,
          stars: starsFor(score, z.par), par: z.par, time: run.time,
          ...(run.klass ? { klass: run.klass, classPar: run.classPar, classStars: starsFor(score, run.classPar) } : {}),
          ghost: ghostSnapshot(z.id, run.time, score, run.s),
        },
        near: [],
      }
    },
    get bests() { return structuredClone(bests) },
    get list() {
      return zones.map((z) => ({
        id: z.id, name: z.name, kind: z.kind, area: z.area, metres: z.metres, par: z.par, x: z.start[0], z: z.start[1], heading: z.h,
        best: bests[z.id]?.score ?? null, stars: bests[z.id]?.stars ?? 0,
        hasGhost: Array.isArray(bests[z.id]?.ghost) && bests[z.id].ghost.length > 0,
        byClass: bests[z.id]?.byClass ? { ...bests[z.id].byClass } : {},
      }))
    },
  }
}
