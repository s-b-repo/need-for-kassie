// Rival racers who make mistakes, crash and can be put out of a race (world.js races, freeway.js Racer).
// Pure logic: the host's handling model does the crashing; this decides when a rival misjudges, how damage slows
// it, when it is out, and whose doing that was.
//
//   const wrecks = createRaceWrecks({ level, town, random })
//   wrecks.tick(dt)                    once a frame, first: the clock touches are timed by
//   after racer.steer(...), before drive():
//     wrecks.steer(r, dt, grip)        sometimes a mistake: rewrites r.input for a moment (runs wide, locks the
//                                      brakes, spins, twitches); a car that is out only coasts to a stop
//     drive(c, r.input, wrecks.tune(r), ...)   a damaged car is slower and grips less
//   wrecks.touched(r, 'player')        the player hit it (world.js rub(): closing speed above 0.3)
//   wrecks.frame(r)                    every frame while it has a car: reads car.damage (drive() adds wall hits,
//                                      rub() crashes) and car.impact; true when it has just gone out
//   wrecks.glide(r, dt)                out of sight (Racer.glide): a small chance it crashes out on its own
//   wrecks.out(r)                      out of the race: leave it out of the places, never put it back on the line
//   wrecks.retire(r)                   out by the rules of the race (an eliminator): it pulls over, and it is no news
//                                      and nobody's takedown
//   wrecks.state(r)                    { damage, smoke, limp, out, by, mistake }
//   wrecks.news                        [{ type: 'mistake', racer, kind } | { type: 'out', racer, by, s }], drained
//                                      by the host: by 'player' (a takedown), 'self', 'rival', 'traffic'
//   r.skill                            this racer's own level, 0..1, when it is not the race's
//   r.pressed                          seconds somebody has been right behind it (racefield.js): it tells on a driver
//   r.nerves                           how much, when not PRESSED times as many mistakes
//
// Who wrecked it: the last to touch it in the 4 s before it went out (the player, a rival or traffic). A wall it
// hits more than 1.5 s after the last touch is its own doing ('self'); shoved into a wall, it counts for the shover.
// The same goes for traffic: a racer that meets it on its own is nobody's takedown.
// Game choices, not measurements: how often racers err (MISTAKES), and the damage at which a car is out (OUT).

export const OUT = 0.92 // car.damage (0..1) at which a racer is out
export const SMOKE = 0.55 // and from which it smokes
export const CREDIT = 4 // seconds a touch counts towards who put it out
// A mistake per second for one racer: base, times how hard the bend ahead is, the racer's skill, its damage.
export const MISTAKES = {
  base: 1 / 55, // a middling racer on a hard bend, undamaged
  straight: 0.25, bend: 2.2, // (straight + bend * how hard the bend is), so mistakes come mostly in bends
  skill: 0.75, // the best crews (level 1) err a quarter as often as the worst
  hurt: 1.5, // a car at full damage errs 2.5 times as often
  town: 1.3, // city streets: walls closer, kerbs, junctions
  pressed: 1.8, after: 3, // times as many with somebody in the mirrors for this many seconds
  away: 1 / 2200, // out of sight: a crash that ends its race, per second
}
const KINDS = {
  wide: [0.7, 1.2], // late turn-in: barely steers, keeps the throttle, runs wide
  lockup: [0.5, 0.8], // brakes locked: slides on straight
  spin: [0.9, 1.1], // handbrake and full lock, then a late catch
  twitch: [0.6, 0.9], // a straight-line over-correction
}
const { min, max, sin, cos, PI } = Math
const clamp = (v, a, b) => min(b, max(a, v))

export function createRaceWrecks({ level = 0.5, town = false, random = Math.random, rate = 1 } = {}) {
  const states = new WeakMap(), news = []
  let clock = 0
  const st = (r) => {
    let s = states.get(r)
    if (!s) states.set(r, (s = { mistake: null, out: false, by: null, last: null, at: -Infinity, damage: 0 }))
    return s
  }
  const skillOf = (r) => 1 - MISTAKES.skill * clamp(r.skill ?? level, 0, 1)
  const damageOf = (r) => clamp(+(r.car?.damage ?? st(r).damage) || 0, 0, 1)
  // How hard the bend ahead is: 0 on a straight, towards 1 where the line asks for a crawl.
  const bendOf = (r, grip) => {
    try {
      const flat = r.tune.top * r.pace
      return flat > 0 ? clamp(1 - r.want(grip) / flat, 0, 1) : 0
    } catch { return 0 }
  }
  function lambda(r, grip) {
    const press = (r.pressed ?? 0) > MISTAKES.after ? r.nerves ?? MISTAKES.pressed : 1
    return MISTAKES.base * (MISTAKES.straight + MISTAKES.bend * bendOf(r, grip)) * skillOf(r) * press * (1 + MISTAKES.hurt * damageOf(r)) * (town ? MISTAKES.town : 1) * rate
  }
  function start(r, s, grip) {
    const bend = bendOf(r, grip), v = max(0, r.car?.speed ?? r.v ?? 0)
    const roll = random()
    let kind
    if (bend > 0.25) kind = roll < 0.45 ? 'wide' : roll < 0.75 && v > 18 ? 'spin' : 'lockup'
    else kind = roll < 0.7 ? 'twitch' : 'lockup'
    const [a, b] = KINDS[kind]
    s.mistake = { kind, left: a + (b - a) * random(), side: random() < 0.5 ? -1 : 1, t: 0 }
    news.push({ type: 'mistake', racer: r, kind })
  }
  function steer(r, dt, grip = 1) {
    const s = st(r), k = r.input
    if (!k) return null
    if (s.out) {
      // The brake pedal of a car that stands is reverse: from a walking pace on, the handbrake holds it.
      const c = r.car, rolls = c && Number.isFinite(c.vx) ? c.vx * sin(c.h) - c.vz * cos(c.h) > 1 : (c?.speed ?? 1) > 1
      Object.assign(k, { gas: 0, brake: rolls ? 0.5 : 0, dir: 0, hand: !rolls, boost: false })
      return 'out'
    }
    if (!s.mistake && dt > 0 && r.car && random() < 1 - Math.exp(-lambda(r, grip) * dt)) start(r, s, grip)
    const m = s.mistake
    if (!m) return null
    m.t += dt
    m.left -= dt
    if (m.kind === 'wide') k.dir *= 0.35
    else if (m.kind === 'lockup') { k.brake = 1; k.gas = 0; k.dir *= 0.5 }
    else if (m.kind === 'spin') {
      // Over the limit: the tail goes (handbrake and lock one way), then a late catch the other way.
      const catching = m.t > 0.55
      k.hand = !catching
      k.dir = catching ? -m.side * 0.8 : m.side
      k.gas = catching ? 0.3 : 0.8
      k.brake = 0
    } else if (m.kind === 'twitch') {
      // The faster it goes the less wheel it takes: a wobble across its lane, not across the road.
      const v = max(0, r.car?.speed ?? 0)
      k.dir = clamp(k.dir + m.side * 0.55 * min(1, (20 / max(v, 1)) ** 2) * sin(m.t * 2 * PI * 1.6), -1, 1)
    }
    const kind = m.kind
    if (m.left <= 0) s.mistake = null
    return kind
  }
  // A slower, looser car as the damage grows: a quarter of the way to out is hardly felt; out, it limps.
  function tune(r) {
    const d = damageOf(r), t = r.tune
    if (d < 0.25 || !t) return t
    const k = (d - 0.25) / 0.75
    return { ...t, top: t.top * (1 - 0.45 * k * k), acc: t.acc * (1 - 0.35 * k), ...(t.grip ? { grip: t.grip * (1 - 0.25 * k) } : {}) }
  }
  function touched(r, by = 'player') {
    const s = st(r)
    if (s.out) return
    // Shoved into the traffic is the doing of whoever shoved.
    if (by === 'traffic' && s.last && s.last !== 'traffic' && clock - s.at <= 1.5) return
    s.last = by
    s.at = clock
  }
  function goOut(r, s, why) {
    s.out = true
    s.mistake = null
    s.by = s.last && clock - s.at <= CREDIT ? s.last : why
    r.out = true
    news.push({ type: 'out', racer: r, by: s.by, s: r.s })
    return true
  }
  // Every frame for each racer with a car, after tick(dt).
  function frame(r) {
    const s = st(r)
    if (s.out || r.done) return false
    const c = r.car
    if (c) {
      s.damage = clamp(+c.damage || 0, 0, 1)
      // A wall the racer hit on its own: nobody's credit unless somebody sent it there moments ago.
      if ((c.impact ?? 0) > 4 && !(s.last && clock - s.at <= 1.5)) { s.last = null }
    }
    if (s.damage >= OUT) return goOut(r, s, 'self')
    return false
  }
  function glide(r, dt) {
    const s = st(r)
    if (s.out || r.done || r.car || !(dt > 0)) return false
    const p = MISTAKES.away * (1 - 0.6 * clamp(r.skill ?? level, 0, 1)) * (town ? MISTAKES.town : 1) * (1 + MISTAKES.hurt * s.damage) * rate
    if (random() < 1 - Math.exp(-p * dt)) { s.damage = 1; return goOut(r, s, 'self') }
    return false
  }
  return {
    tick(dt) { clock += max(0, +dt || 0) },
    steer,
    tune,
    touched,
    frame,
    glide,
    out: (r) => !!states.get(r)?.out,
    retire(r) { Object.assign(st(r), { out: true, mistake: null, by: 'rules' }); r.out = true },
    state(r) {
      const s = st(r), d = s.out && s.by !== 'rules' ? max(s.damage, OUT) : damageOf(r)
      return { damage: d, smoke: d >= SMOKE, limp: d >= 0.25, out: s.out, by: s.by, mistake: s.mistake?.kind ?? null }
    },
    get news() { return news.splice(0) },
  }
}