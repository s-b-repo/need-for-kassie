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
const KEY = 'need-for-kassie:zones:1'
const { hypot, abs, min, max, atan2, PI, floor } = Math

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const wrap = (a) => ((a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI

// Drift points a second: the angle (to 2.5 times the threshold) times the speed, as hustle.js judges a drift.
export function driftRate(speed, slip, air) {
  if (air || speed < 11 || abs(slip) < 0.26) return 0
  return 100 * min(2.5, abs(slip) / 0.26) * (speed / 20)
}
export const starsFor = (score, par) => par.filter((p) => score >= p).length

export function createZones(data, storage = memory()) {
  const zones = (data?.zones ?? []).filter((z) => Array.isArray(z.path) && z.path.length >= 4).map((z) => {
    const n = z.path.length / 2, cum = new Float64Array(n)
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + hypot(z.path[2 * i] - z.path[2 * i - 2], z.path[2 * i + 1] - z.path[2 * i - 1])
    const h = atan2(z.path[2] - z.path[0], -(z.path[3] - z.path[1]))
    return { ...z, n, cum, len: cum[n - 1], start: [z.path[0], z.path[1]], h }
  })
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

  function frame(dt, car = {}) {
    const out = []
    if (!(dt > 0)) return out
    const { x = 0, z = 0, heading = 0, speed = 0 } = car
    if (!run) {
      near = []
      for (const zone of zones) {
        const d = hypot(x - zone.start[0], z - zone.start[1])
        if (d < 600) near.push({ id: zone.id, name: zone.name, kind: zone.kind, distance: d, x: zone.start[0], z: zone.start[1], heading: zone.h })
        if (d <= START && speed > 3 && abs(wrap(heading - zone.h)) <= FACING) {
          run = { zone, s: 0, seg: 0, off: 0, time: 0, points: 0 }
          out.push({ type: 'zone-start', id: zone.id, name: zone.name, kind: zone.kind, par: zone.par, best: bests[zone.id]?.score ?? null })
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
    if (run.s >= zone.len - 8) {
      const score = zone.kind === 'drift' ? Math.round(run.points) : Math.round((run.s / Math.max(run.time, 0.1)) * 3.6)
      const stars = starsFor(score, zone.par)
      const prev = bests[zone.id] ?? null
      const better = !prev || score > prev.score
      const reward = REWARD * max(0, stars - (prev?.stars ?? 0)) + (better && prev ? BEST : 0)
      if (better) bests[zone.id] = { score, stars: max(stars, prev?.stars ?? 0) }
      save()
      out.push({ type: 'zone-done', id: zone.id, name: zone.name, kind: zone.kind, score, stars, par: zone.par, best: better, previous: prev?.score ?? null, reward, threeStars: threeStars() })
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
        const lost = Math.round(run.points / 2)
        run.points -= lost
        return [{ type: 'zone-hit', id: run.zone.id, lost }]
      }
      return []
    },
    cancel() { run = null },
    get state() {
      if (!run) return { active: null, near }
      const z = run.zone
      const score = z.kind === 'drift' ? Math.round(run.points) : run.time > 0.5 ? Math.round((run.s / run.time) * 3.6) : 0
      return { active: { id: z.id, name: z.name, kind: z.kind, progress: min(1, run.s / z.len), score, stars: starsFor(score, z.par), par: z.par, time: run.time }, near: [] }
    },
    get bests() { return JSON.parse(JSON.stringify(bests)) },
    get list() { return zones.map((z) => ({ id: z.id, name: z.name, kind: z.kind, area: z.area, metres: z.metres, par: z.par, x: z.start[0], z: z.start[1], heading: z.h, best: bests[z.id]?.score ?? null, stars: bests[z.id]?.stars ?? 0 })) },
  }
}
