// People get it wrong: police units, private firms, hit squads and ordinary drivers. Pure logic; roam.js asks it
// and does the driving. Rivals in a race have their own (racewrecks.js), racing ministers theirs (bluelights.js).
//
//   const slips = createMistakes({ random })
//   chase.slips = slips                      a Pursuit's units err (roam.js Pursuit.update):
//     slips.astray(u, dt, player, city, sight)  a wrong turn: { x, z } to drive to instead, or null
//     slips.steer(u, dt, { turn, grip, night })  now and then rewrites u.input for a moment; the kind, or null
//   slips.dispatch(dt, { heat, seen, unseen })  once each time KSS loses the car, control may get it wrong:
//                                            { kind: 'wrong-street' | 'wrong-car', seconds } the units are blind for, or null
//   slips.traffic(traffic, dt, car, { night, wet })  picks a driver near the car to slip (Traffic.slip, slipKind)
//   slips.paperwork()                        true when the officer botches the ticket: no fine
//   slips.news                               [{ who: 'unit', kind, unit } | { who: 'driver', kind, i }], drained by the host
//
// Rates are game choices, not statistics.
const { min, max, abs, sin, cos, hypot, exp, floor } = Math

// A unit's mistakes per second: base, times how hard it is turning, the wet, the dark and its own damage.
export const RATE = { base: 1 / 38, straight: 0.35, turn: 1.8, wet: 1.2, night: 0.4, hurt: 1 }
export const REST = 7 // s before the same unit errs again
export const CARE = { patrol: 1, kestrel: 0.5, tactical: 0.7, rhino: 0.8, military: 0.3, recovery: 1.2, response: 1.2, civil: 1.1 }
// Seconds each lasts.
export const UNIT = { wide: [0.7, 1.2], lockup: [0.6, 1], spin: [0.9, 1.2], stall: [1.4, 2.6], lost: [3, 5] }
export const DISPATCH = { chance: 0.25, after: 2.5, rest: 60 }
export const PAPERWORK = 0.07
// What an ordinary driver does wrong. The numbers are Traffic.slipKind.
export const DRIVER = { doze: 1, jump: 2, drift: 3, brake: 4, blink: 5, stall: 6 }
const LASTS = { doze: [2.5, 5], jump: [4, 5], drift: [1.6, 2.6], brake: [0.7, 1.1], blink: [5, 8], stall: [3, 6] }
export const EVERY = 9 // s between slips among the drivers around the car, on average
export const NEAR = 160 // m: only where it shows

export function createMistakes({ random = Math.random } = {}) {
  const states = new WeakMap(), news = []
  let asked = false, rest = 0
  const between = ([a, b]) => a + (b - a) * random()
  const st = (u) => { let s = states.get(u); if (!s) states.set(u, (s = { kind: null, left: 0, t: 0, side: 1, rest: 2 + 4 * random(), to: null })); return s }
  const care = (u) => (CARE[u.firm ?? u.kind] ?? 1) * (u.temper ?? 1)
  function begin(u, s, kind) {
    Object.assign(s, { kind, left: between(UNIT[kind]), t: 0, side: random() < 0.5 ? -1 : 1 })
    news.push({ who: 'unit', kind, unit: u })
    return kind
  }
  const over = (s) => { s.kind = s.to = null; s.rest = REST }

  // Down the wrong street: only while the unit cannot see the car and is finding its way by the map.
  function astray(u, dt, player, city, sight) {
    const s = st(u)
    if (s.kind === 'lost') {
      if (sight || (s.left -= dt) <= 0 || !s.to || hypot(s.to.x - u.car.x, s.to.z - u.car.z) < 10) { over(s); u.think = 0; return null }
      return s.to
    }
    if (sight || s.kind || s.rest > 0 || !(random() < 1 - exp(-RATE.base * 1.5 * care(u) * dt))) return null
    const node = city.nearestNode?.(u.car.x, u.car.z)
    let best = null, far = hypot(u.car.x - player.x, u.car.z - player.z)
    for (const e of node?.edges ?? []) {
      if (e.dead || e.kind > 7 || (e.a !== node.key && e.flags & 1)) continue
      const to = city.nodes.get(e.a === node.key ? e.b : e.a), d = to ? hypot(to.x - player.x, to.z - player.z) : 0
      if (d > far) { far = d; best = to }
    }
    if (!best) return null
    begin(u, s, 'lost')
    return (s.to = { x: best.x, z: best.z })
  }
  function steer(u, dt, { turn = 0, grip = 1, night = 0 } = {}) {
    const s = st(u), k = u.input, v = u.car.speed ?? 0
    if (s.kind === 'lost') return 'lost'
    if (!s.kind) {
      if (s.rest > 0) { s.rest -= dt; return null }
      if (!(dt > 0) || v < 7) return null
      const rate = RATE.base * (RATE.straight + RATE.turn * min(1, abs(turn))) * (1 + RATE.wet * max(0, 1 - grip) * 2) * (1 + RATE.night * night) * (1 + RATE.hurt * (u.car.damage ?? 0)) * care(u)
      if (random() >= 1 - exp(-rate * dt)) return null
      const r = random()
      begin(u, s, abs(turn) > 0.35 ? (r < 0.45 ? 'wide' : r < 0.75 && v > 13 ? 'spin' : 'lockup') : r < 0.5 ? 'lockup' : r < 0.75 ? 'stall' : v > 18 ? 'spin' : 'wide')
    }
    s.t += dt
    s.left -= dt
    const kind = s.kind
    if (kind === 'wide') { k.dir *= 0.25; k.brake = 0; k.gas = 1 }
    else if (kind === 'lockup') { k.brake = 1; k.gas = 0; k.dir *= 0.4 }
    else if (kind === 'stall') { k.gas = 0; k.brake = 0; k.hand = false }
    else if (kind === 'spin') {
      const caught = s.t > 0.6
      k.hand = !caught
      k.dir = caught ? -s.side * 0.8 : s.side
      k.gas = caught ? 0.3 : 0.8
      k.brake = 0
    }
    if (s.left <= 0) over(s)
    return kind
  }
  // One roll each time the car is lost, never against the army or a full closure.
  function dispatch(dt, { heat = 0, seen = false, unseen = 0 } = {}) {
    rest = max(0, rest - dt)
    if (seen || heat < 1) { asked = false; return null }
    if (asked || unseen < DISPATCH.after) return null
    asked = true
    if (rest > 0 || heat >= 7 || random() >= DISPATCH.chance) return null
    rest = DISPATCH.rest
    return random() < 0.5 ? { kind: 'wrong-street', seconds: 7 } : { kind: 'wrong-car', seconds: 10 }
  }
  function traffic(t, dt, car, { night = 0, wet = 0 } = {}) {
    if (!t.slip || !t.n || !(random() < 1 - exp((-dt * (1 + 0.6 * night + 0.6 * wet)) / EVERY))) return null
    for (let tries = 0; tries < 40; tries++) {
      const i = floor(random() * t.n)
      if (t.state[i] || !t.edge[i] || t.slip[i] > 0 || t.crashed[i] > 0 || t.verge[i] > 0 || t.hold[i] > 0) continue
      if (abs(t.x[i] - car.x) > NEAR || abs(t.z[i] - car.z) > NEAR) continue
      const e = t.edge[i], left = t.dir[i] > 0 ? e.len - t.s[i] : t.s[i], node = t.city.nodes.get(t.dir[i] > 0 ? e.b : e.a)
      const robot = !!node?.signal && node.edges.length > 2, v = t.v[i], r = random()
      let kind
      if (v < 0.5) { if (!robot || left > 60) continue; kind = 'doze' }
      else if (robot && left < 70 && v > 5 && r < 0.4) kind = 'jump'
      else kind = r < 0.6 ? 'drift' : r < 0.75 ? 'brake' : r < 0.92 ? 'blink' : 'stall'
      t.slip[i] = between(LASTS[kind])
      t.slipKind[i] = DRIVER[kind]
      t.slipSide[i] = random() < 0.6 ? -1 : 1 // mostly towards the middle of the road
      const n = { who: 'driver', kind, i }
      news.push(n)
      return n
    }
    return null
  }
  return { astray, steer, dispatch, traffic, paperwork: () => random() < PAPERWORK, state: (u) => states.get(u)?.kind ?? null, get news() { return news.splice(0) } }
}
