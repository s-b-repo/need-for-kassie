// Anti-cheat for peer-to-peer play, where there is no server to trust: every player referees every other
// player's car from the states they send, and peers vote on race results. Pure logic for Node and the
// browser.
//
//   const ref = createReferee({ specOf: (build) => ({ top: 75, accel: 16 }) })
//   const v = ref.observe(peerId, update)   // -> { ok, flags: [...], score, verdict: 'ok' | 'warn' | 'kick' }
//   update: { seq, t (sender ms), x, y, z, h, vx, vz, build, recover (true on the reset key), air }
//
// What it catches, each as a weighted strike that decays with time, so one odd frame (a crash shove, a
// lag spike) is forgiven and a pattern is not:
//   'schema'    missing or non-finite numbers, or a world-sized jump in seq or position
//   'speed'     a car claiming more speed than its build's top speed allows (with boost and a margin)
//   'ground'    more ground covered over the last TRAIL ms of our own clock than that top speed allows,
//               so a car that claims a legal speed and moves faster is caught too
//   'teleport'  a move longer than its speed could cover since the last update; with `recover` (the reset
//               key, a tow, a story drive's start) a jump is allowed, but only one every RESET_GAP, and one
//               further than RESET_REACH only every TRAVEL_GAP ('travel' when sooner)
//   'resets'    resets more often than RESET_GAP
//   'accel'     a change of velocity no engine, brake or crash gives
//   'clock'     the sender's clock gaining on ours (a speed hack). Measured on the smallest gap ever seen
//               between its timestamps and our arrival times, which delay cannot lower: a relay that holds
//               packets back and lets them go late gets an honest player one strike at most.
//   'climb'     rising faster than any ramp throws a car
// Old or repeated seq numbers are dropped without a strike (UDP reorders), and so are states closer
// together than MIN_GAP of the sender's time (the bridge never sends faster): a flood earns nothing.
//
//   const w = createWitness(); w.report(observer, raceId, { order: [ids], times: { id: s } }); w.result(raceId, members)
// A race result stands when at least two thirds of the members who reported agree on the order; a time
// shorter than the course allows at top speed is struck out.
export const WEIGHTS = { schema: 6, speed: 2, ground: 5, teleport: 4, travel: 8, resets: 2, accel: 1, clock: 6, climb: 2 }
export const WARN = 6, KICK = 14, DECAY = 0.5 // strikes forgiven per second
export const RESET_GAP = 4000 // ms
export const RESET_REACH = 400 // m: the reset key puts the car on the nearest street
export const TRAVEL_GAP = 60e3 // ms: a longer jump (a story drive's start, a tow home) at most this often
export const MIN_GAP = 25 // ms of sender time between two states that are both refereed
export const TRAIL = 2000 // ms of our clock over which the ground covered is measured
export const GAIN = 1500 // ms the sender's clock may gain on ours before it counts as a speed hack
const WORLD = 2e5 // m: the map is far smaller

export function createReferee({ specOf = () => ({ top: 75, accel: 16 }), now = () => Date.now(), boost = 1.25, margin = 1.1 } = {}) {
  const peers = new Map()
  function observe(id, u) {
    const t = now()
    let p = peers.get(id)
    if (!p) peers.set(id, (p = { last: null, score: 0, at: t, resets: -Infinity, travel: -Infinity, trail: [], low: Infinity, lows: [], flags: {} }))
    p.score = Math.max(0, p.score - ((t - p.at) / 1000) * DECAY)
    p.at = t
    const flags = []
    const strike = (k) => { flags.push(k); p.score += WEIGHTS[k]; p.flags[k] = (p.flags[k] ?? 0) + 1 }
    const nums = ['seq', 't', 'x', 'y', 'z', 'h', 'vx', 'vz']
    if (!u || nums.some((k) => typeof u[k] !== 'number' || !Number.isFinite(u[k])) || Math.abs(u.x) > WORLD || Math.abs(u.z) > WORLD || Math.abs(u.y) > 1e4) {
      strike('schema')
      return verdict(p, flags, false)
    }
    const last = p.last
    if (last && u.seq <= last.seq) return { ok: false, flags: ['stale'], score: p.score, verdict: p.score >= KICK ? 'kick' : p.score >= WARN ? 'warn' : 'ok' }
    if (last && u.t > last.t && u.t - last.t < MIN_GAP) return { ok: false, flags: ['stale'], score: p.score, verdict: p.score >= KICK ? 'kick' : p.score >= WARN ? 'warn' : 'ok' }
    if (last && u.seq - last.seq > 1e6) strike('schema')
    // The car's last build: a state without one is judged as the car it last said it was.
    const build = u.build !== undefined ? u.build : p.build
    const spec = specOf(build) ?? { top: 75, accel: 16 }
    const top = spec.top * boost * margin
    const speed = Math.hypot(u.vx, u.vz)
    if (speed > top) strike('speed')
    if (last) {
      const dt = (u.t - last.t) / 1000
      if (dt <= 0) {
        strike('clock')
        return verdict(p, flags, false)
      }
      const moved = Math.hypot(u.x - last.x, u.z - last.z)
      const could = (Math.max(speed, Math.hypot(last.vx, last.vz)) + spec.top * 0.15) * dt + 3
      if (u.recover) {
        if (t - p.resets < RESET_GAP) strike('resets')
        p.resets = t
        if (moved > could + RESET_REACH) { if (t - p.travel < TRAVEL_GAP) strike('travel'); p.travel = t }
        p.trail = []
      } else {
        if (moved > could) strike('teleport')
        const dv = Math.hypot(u.vx - last.vx, u.vz - last.vz)
        if (dv / dt > spec.accel * 2.5 + 25 && dt > 0.02) strike('accel')
        if (!u.air && (u.y - last.y) / dt > 30) strike('climb')
      }
      // The ground really covered over the last TRAIL ms of our clock, whatever speed the car claims.
      if (!u.recover) {
        p.trail.push([t, u.x, u.z])
        while (p.trail.length > 2 && t - p.trail[1][0] >= TRAIL) p.trail.shift()
        const [t0, x0, z0] = p.trail[0], span = (t - t0) / 1000
        if (span * 1000 >= TRAIL && Math.hypot(u.x - x0, u.z - z0) > top * span + 8) { strike('ground'); p.trail = [[t, u.x, u.z]] }
      }
    }
    // A speed hack runs the sender's clock fast, so the smallest (our arrival - its stamp) ever seen keeps
    // falling. Lateness never lowers that minimum, and a relay that held the first packets back can lower
    // it once, by as long as it held them: one strike at most, never a pattern. A fall of more than GAIN
    // within 10 s is a strike.
    p.low = Math.min(p.low, t - u.t)
    p.lows.push([t, p.low])
    while (p.lows.length > 1 && t - p.lows[0][0] > 10000) p.lows.shift()
    if (p.lows[0][1] - p.low > GAIN) { strike('clock'); p.lows = [[t, p.low]] }
    if (u.build !== undefined) p.build = u.build
    p.last = { seq: u.seq, t: u.t, x: u.x, y: u.y, z: u.z, vx: u.vx, vz: u.vz }
    return verdict(p, flags, true)
  }
  const verdict = (p, flags, ok) => ({ ok: ok && p.score < KICK, flags, score: p.score, verdict: p.score >= KICK ? 'kick' : p.score >= WARN ? 'warn' : 'ok' })
  return {
    observe,
    forget(id) { peers.delete(id) },
    state(id) { const p = peers.get(id); return p ? { score: p.score, flags: { ...p.flags } } : null },
  }
}

// The shortest time a course can take: its length at the fastest any car may go.
export const minTime = (metres, top = 75, boost = 1.25) => metres / (top * boost * 1.1)

export function createWitness({ quorum = 2 / 3 } = {}) {
  const races = new Map() // raceId -> Map(observer -> { order, times })
  return {
    report(observer, raceId, { order = [], times = {} } = {}) {
      if (!Array.isArray(order) || order.length > 16) return false
      if (!races.has(raceId)) races.set(raceId, new Map())
      races.get(raceId).set(observer, { order: order.map(String), times: { ...times } })
      return true
    },
    result(raceId, members, { metres = 0, top = 75 } = {}) {
      const reports = [...(races.get(raceId)?.entries() ?? [])].filter(([o]) => members.includes(o))
      if (!reports.length) return { agreed: false, reason: 'no reports' }
      const tally = new Map()
      for (const [, r] of reports) { const k = r.order.join(','); tally.set(k, (tally.get(k) ?? 0) + 1) }
      const [best, votes] = [...tally].sort((a, b) => b[1] - a[1])[0]
      const agreed = votes >= Math.ceil(reports.length * quorum) && reports.length >= Math.min(2, members.length)
      const order = best ? best.split(',') : []
      const times = {}, struck = []
      const floor = metres ? minTime(metres, top) : 0
      for (const id of order) {
        const seen = reports.map(([, r]) => +r.times[id]).filter(Number.isFinite).sort((a, b) => a - b)
        if (!seen.length) continue
        const median = seen[Math.floor(seen.length / 2)]
        if (median < floor) struck.push(id)
        else times[id] = median
      }
      return { agreed, votes, reporters: reports.length, order: order.filter((id) => !struck.includes(id)), times, struck }
    },
  }
}
