// The plays: KSS cars that work together. One at a time, said at least WARN seconds before it bites, and each with a way
// out that works. Pure logic: roam.js Pursuit asks it where a unit in a play drives, and nothing changes without it.
//
//   chase.plays = createPlays({ random })      null, as for story chases, hit squads and angry drivers: no plays
//     plays.step(dt, player, chase)   each update, before the units move
//     plays.target(u)                 { x, z, slow, room } for a unit in the play, else null. The same object every time
//     plays.live                      a play is on: no roadblock or loose stinger starts now
//     plays.beam                      { x, z } where the helicopter's light points in a night net, else null
//     plays.now                       { id, unit, side, phase, t } for the warning and the marks, or null
//     plays.likes                     the play an officer on this chase likes best (kssfaces.js), set by the host
//     plays.news                      drained by the host: { type, id, side }. type: 'radio' a second before the warning,
//                                     'warn', 'beaten', 'landed', and 'off' when it came to nothing, for either
//     plays.reset()                   the chase is over
//
//   box      3 stars, three cars: front, side and rear. Brake late, or push out of the open side
//   pit      4, a Kestrel on the rear quarter turns in. Brake, or steer into it
//   rolling  4, Tactical and a patrol side by side in front, ever slower. Round them, by the shoulder or the other lane
//   funnel   5, cars behind push him towards a stinger. Off that road, or by the end that is open
//   net      5 at night, the helicopter's light: 3 seconds in it, and everybody knows. Do not drive a straight line
//   ram      6, a Rhino from the front. Swerve late, and it is out for 8 seconds
const { sin, cos, min, max, abs, hypot, atan2 } = Math

export const PLAYS = {
  box: { stars: 3, time: 12 }, pit: { stars: 4, time: 2.6 }, rolling: { stars: 4, time: 26 },
  funnel: { stars: 5, time: 20 }, net: { stars: 5, time: 8 }, ram: { stars: 6, time: 14 },
}
export const WARN = 2.8, RADIO = 1, REST = [20, 35], FIRST = 12
export const NET = { touch: 3, radius: 5.5, night: 0.5, follow: 0.9, late: 3 } // seconds in the light, m, how dark, how fast it follows
export const RAM = { speed: 18, last: 12, lock: 1.5 } // m/s; seconds before they meet that the Rhino cannot turn any more
export const PIT = { spin: 2.6, seconds: 0.6 } // rad/s, and for how long: what the push behind his back wheel gives the car
export const OUT = 8 // seconds that a Rhino that missed is out
export const PAY = { cash: 800, full: 6, after: 200, cooldown: 5 } // rand, the first so many of a chase, then; seconds off the gadget

export function createPlays({ random = Math.random } = {}) {
  const AIM = { x: 0, z: 0, slow: 0, room: 0 }, beam = { x: 0, z: 0 }
  let rest = FIRST, now = null, last = ''
  // Where something is, seen from him: f ahead, s to the right.
  const f = (p, x, z) => (x - p.x) * sin(p.h) - (z - p.z) * cos(p.h)
  const s = (p, x, z) => (x - p.x) * cos(p.h) + (z - p.z) * sin(p.h)
  const dist = (u, p) => hypot(u.car.x - p.x, u.car.z - p.z)
  const fit = (u) => u.role !== 3 && !u.firm && !u.civil && !u.gone && !(u.emp > 0) && !(u.car.damage > 0.85)
  const nearest = (chase, player, kind, reach, except, away) => {
    let best = null, d = reach
    for (const u of chase.units) if (u !== except && fit(u) && (!kind || u.kind === kind) && dist(u, player) < d && (!away || unseen(u, player, chase.city))) { d = dist(u, player); best = u }
    return best
  }
  // Not a car he is looking at.
  const unseen = (u, player, city) => { const d = dist(u, player); return d > 260 || (d > 45 && f(player, u.car.x, u.car.z) < 0) || (d > 45 && city.blocked(player.x, player.z, u.car.x, u.car.z)) }
  function put(u, at, off, h, v, city) {
    const c = u.car, x = at.x + cos(at.h) * off, z = at.z + sin(at.h) * off
    Object.assign(c, { x, z, h, vx: sin(h) * v, vz: -cos(h) * v, speed: v, w: 0, y: city.nearestRoad(at.x, at.z, 8, (e) => e === at.e)?.y ?? c.y })
    Object.assign(u, { path: null, think: 0, stuck: 0, backing: 0, dodge: 0 })
  }
  const NO = 2 | 4 | 16 | 64 // a bridge, a tunnel, a roundabout, a ramp (roam.js F)
  const straight = (at, width) => at && at.lift <= 0.3 && !(at.e.flags & NO) && at.e.width >= width

  const far = (player) => max(190, player.speed * 6) // m ahead of him: where the rolling block starts

  // Who takes part, or null when they are not there. Nothing is moved yet.
  const force = {
    box(chase, player) {
      const list = chase.units.filter((u) => fit(u) && u.kind !== 'rhino' && dist(u, player) < 80)
      return list.length < 3 ? null : { units: list.sort((a, b) => f(player, b.car.x, b.car.z) - f(player, a.car.x, a.car.z)).slice(0, 3) }
    },
    pit(chase, player) { const u = nearest(chase, player, 'kestrel', 45); return u && f(player, u.car.x, u.car.z) < 6 ? { units: [u] } : null },
    rolling(chase, player) {
      const a = nearest(chase, player, 'tactical', 600, null, true), b = nearest(chase, player, 'patrol', 600, null, true)
      return a && b && straight(chase.ahead(player, far(player)), 7) ? { units: [a, b] } : null
    },
    funnel(chase, player) { const a = nearest(chase, player, null, 120), b = nearest(chase, player, null, 120, a); return a && b && !chase.stinger ? { units: [a, b] } : null },
    net(chase) { return chase.air.on && chase.air.sees && chase.air.fuel > 18 && chase.night > NET.night ? { units: [] } : null },
    ram(chase, player) { const u = nearest(chase, player, 'rhino', 800, null, true); return u && straight(chase.ahead(player, max(260, player.speed * 7.5)), 6) ? { units: [u] } : null },
  }
  // It is said, and the cars take their places. False: this street is no good for it.
  const begin = {
    box(p) { ;['front', 'side', 'rear'].forEach((r, i) => { p.units[i].play = r }); p.side = s(p.player, p.units[1].car.x, p.units[1].car.z) >= 0 ? 1 : -1; return true },
    pit(p) { p.units[0].play = 'pit'; p.side = s(p.player, p.units[0].car.x, p.units[0].car.z) >= 0 ? 1 : -1; return true },
    rolling(p, chase, player) {
      const at = chase.ahead(player, far(player))
      if (!straight(at, 7)) return false
      p.gap = 3.1 // nobody fits between them
      p.units.forEach((u, i) => { put(u, at, (i ? 0.5 : -0.5) * p.gap, at.h, 11, chase.city); u.play = i ? 'right' : 'left' })
      return true
    },
    funnel(p, chase, player) {
      const strip = chase.strip(player, max(170, player.speed * 5.5))
      if (!strip) return false
      strip.play = true
      p.strip = strip
      p.units.forEach((u, i) => { u.play = i ? 'pushRight' : 'pushLeft' })
      return true
    },
    net(p, chase, player) { beam.x = chase.air.x; beam.z = chase.air.z; p.touch = 0; p.vx = player.vx; p.vz = player.vz; return true },
    ram(p, chase, player) {
      const at = chase.ahead(player, max(260, player.speed * 7.5))
      if (!straight(at, 6)) return false
      put(p.units[0], at, 0, at.h + Math.PI, 12, chase.city)
      p.units[0].play = 'ram'
      return true
    },
  }
  // While it goes on, from the warning. Returns 'beaten', 'landed', 'off' or null.
  const run = {
    box(p, dt, player) {
      const [front, side, rear] = p.units
      let all = 0
      for (const u of p.units) if (dist(u, player) < 13) all++
      if (all >= 2) p.on = true
      const ahead = f(player, front.car.x, front.car.z)
      // They do what he did a moment ago: that is why braking late works.
      p.lag = p.lag ? p.lag + (player.speed - p.lag) * min(1, dt / 1.3) : player.speed
      if (p.t < WARN) { p.v = player.speed; return null }
      if (front.led && ahead < -2) return 'beaten' // round the front one, by the open side
      if (player.speed < 5 && dist(front, player) < 13 && dist(rear, player) < 13 && dist(side, player) < 20) return (p.stuck += dt) > 1.2 ? 'landed' : null
      p.stuck = max(0, p.stuck - dt)
      if (!p.on) return null
      // Braked late: they are past him. Or out of it, by the side that was open.
      if (player.speed > 5 && f(player, side.car.x, side.car.z) > 6 && ahead > 11) return 'beaten'
      return dist(front, player) > 32 && dist(rear, player) > 24 ? 'beaten' : null
    },
    pit(p, dt, player) {
      const u = p.units[0], ahead = f(player, u.car.x, u.car.z), d = dist(u, player)
      if (p.t < WARN || !p.bite) {
        // It has to be on the quarter before it can turn in.
        if (d < 7) p.on = true
        if (u.rammed > 2 && player.speed > 8 && p.t > 0.4 && d < 6) return 'beaten' // he took it first
        if (p.t > WARN && d < 6.5 && ahead < 1) { p.bite = p.t; p.v = player.speed; p.h = player.h; u.rammed = 0 }
        return p.t > 9 ? 'off' : null
      }
      if (u.rammed > 1.5 && !p.hit) {
        p.hit = p.t
        // A push behind the back wheel turns a car round, unless he is braking or has already turned into it.
        const into = sin(player.h - p.h) * p.side > 0.04, braking = player.speed < p.v - 1.5
        if (!into && !braking) p.spun = true
      }
      // Round he goes, for a moment. Steering against it takes most of that away.
      if (p.spun && p.t < p.hit + PIT.seconds) player.w = p.side * PIT.spin * ((player.steer ?? 0) * p.side < -0.25 ? 0.3 : 1)
      // It worked when he goes round: he slides, whatever he does with the wheel.
      // Who catches the slide in time has beaten it as well.
      if (p.hit) return p.t < p.hit + 0.9 ? null : p.spun && (player.speed < p.v * 0.75 || abs(sin(player.h - p.h)) > 0.45) ? 'landed' : 'beaten'
      return ahead > 2.5 || p.t > p.bite + PLAYS.pit.time || d > 14 ? 'beaten' : null
    },
    rolling(p, dt, player, chase) {
      const [a, b] = p.units, far = min(dist(a, player), dist(b, player))
      if (far < 40) p.on = true
      const x = (a.car.x + b.car.x) / 2, z = (a.car.z + b.car.z) / 2, h = atan2(sin(a.car.h) + sin(b.car.h), cos(a.car.h) + cos(b.car.h))
      const past = (player.x - x) * sin(h) - (player.z - z) * cos(h), off = abs((player.x - x) * cos(h) + (player.z - z) * sin(h))
      if (p.on && past > 5 && off < 30) return 'beaten'
      if (p.on && past < 0 && far < 16 && player.speed < 9) return (p.stuck += dt) > 4 ? 'landed' : null
      return far > 340 || off > 90 ? 'off' : null
    },
    funnel(p, dt, player, chase) {
      const g = p.strip
      if (g.hit) return 'landed'
      const dx = player.x - g.x, dz = player.z - g.z, past = dx * sin(g.h) - dz * cos(g.h), off = abs(dx * cos(g.h) + dz * sin(g.h))
      if (past > 4 && off < 14) return 'beaten' // by the open end
      if (p.t > WARN && off > 45) return 'beaten' // off that road
      return chase.stinger !== g || hypot(dx, dz) > 420 ? 'off' : null
    },
    net(p, dt, player, chase) {
      if (!chase.air.on) return 'off'
      // It goes by where he was heading a moment ago: it finds somebody who drives a straight line at one speed, and a bend
      // or the brakes send it wide. And it swings to and fro.
      const late = min(1, dt / NET.late)
      p.vx += (player.vx - p.vx) * late; p.vz += (player.vz - p.vz) * late
      const swing = sin(p.t * 1.5) * 13, lead = 1 / NET.follow, k = min(1, dt * NET.follow)
      const tx = player.x + p.vx * lead + cos(player.h) * swing, tz = player.z + p.vz * lead + sin(player.h) * swing
      beam.x += (tx - beam.x) * k; beam.z += (tz - beam.z) * k
      if (p.t < WARN) return null
      const covered = !chase.air.sees && chase.covered
      if (!covered && hypot(player.x - beam.x, player.z - beam.z) < NET.radius) p.touch += dt
      return p.touch >= NET.touch ? 'landed' : null
    },
    ram(p, dt, player) {
      const u = p.units[0], ahead = f(player, u.car.x, u.car.z), d = dist(u, player)
      if (d < 60) p.on = true
      if (u.rammed > 3 && d < 9) return 'landed'
      // It cannot turn any more this close: it goes where he was heading.
      if (d < max(30, player.speed + u.car.speed) * RAM.lock && !p.lock) p.lock = { x: player.x + player.vx * 0.35 + sin(u.car.h) * 40, z: player.z + player.vz * 0.35 - cos(u.car.h) * 40 }
      if (p.on && ahead < -4) { u.emp = OUT; return 'beaten' }
      return (p.t > 3 && d > 380) || (p.on && d > 90) ? 'off' : null
    },
  }

  const plays = {
    news: [], likes: '', beaten: 0,
    get live() { return !!now },
    get now() { return now },
    get beam() { return now?.id === 'net' && now.phase === 'on' ? beam : null },
    reset() { end(); rest = FIRST; plays.beaten = 0; plays.news.length = 0 },
    // This play next, as soon as it can be: for the tests and for trying one out.
    call(id) { if (!now) { rest = 0; plays.next = id } },
    next: '',
    step(dt, player, chase) {
      if (!now) {
        if (chase.heat < 3 || !chase.seen || chase.jammed > 0 || chase.blind > 0 || chase.block || player.hidden || player.speed < 10) return
        if ((rest -= dt) > 0) return
        rest = 2
        start(player, chase)
        return
      }
      const p = now
      p.t += dt
      if (p.phase === 'radio') {
        if (p.t < RADIO) return
        // The street may have changed in that second, and the cars with it.
        const who = chase.seen && !chase.block ? force[p.id](chase, player) : null
        if (who) p.units = who.units
        p.t = 0
        p.player = player
        if (!who || !begin[p.id](p, chase, player)) { end(); rest = 3; return }
        p.phase = 'on'
        for (const u of p.units) u.rammed = 0
        plays.news.push({ type: 'warn', id: p.id, side: p.side })
        return
      }
      const gone = p.units.some((u) => u.gone || u.emp > 0 || !((u.car.damage ?? 0) < 1)), most = WARN + PLAYS[p.id].time
      let how = gone ? (p.on || p.id === 'funnel' ? 'beaten' : 'off') : chase.jammed > 0 || (player.damage ?? 0) >= 1 ? 'off' : run[p.id](p, dt, player, chase)
      if (!how && p.t > (p.id === 'pit' ? 12 : most)) how = p.id === 'net' || (p.on && p.id === 'box' && player.speed > 8) ? 'beaten' : 'off'
      if (!how && chase.unseen > 4 && p.id !== 'funnel') how = p.on ? 'beaten' : 'off'
      if (!how) return
      if (how === 'beaten') plays.beaten++
      if (how === 'landed' && p.id === 'net') chase.meter = min(1, chase.meter + 0.5)
      plays.news.push({ type: how, id: p.id, side: p.side })
      end()
      rest = REST[0] + random() * (REST[1] - REST[0])
    },
    target(u) {
      const p = now
      if (!u.play || !p || p.phase !== 'on') return null
      const { player } = p, c = u.car, sh = sin(player.h), ch = cos(player.h), v = player.speed, early = p.t < WARN
      const at = (ahead, side, slow, room) => { AIM.x = player.x + sh * ahead + ch * side; AIM.z = player.z - ch * ahead + sh * side; AIM.slow = slow; AIM.room = room; return AIM }
      const ahead = f(player, c.x, c.z)
      switch (u.play) {
        // Round him on the open side, then in front, and then slower and slower.
        case 'front':
          if (ahead > 8) u.led = true
          else if (ahead < -2) u.led = false
          u.brace = u.led && !early ? 3 : 1 // on its brakes, with its weight against him
          return !u.led ? at(max(14, ahead + 14), -p.side * 3.4, v + 14, 0) : at(ahead + 20, 0, early ? v + (ahead > 14 ? -4 : 3) : max(1, min(v + 1, p.v - (p.t - WARN) * 3.5)), 0)
        case 'side': return at(ahead + 16, p.side * (early ? 3.6 : 2.5), (p.lag || v) + (ahead > 1 ? max(-4, -0.8 * ahead) : ahead > -3 ? 2 : 7), 0)
        case 'rear': return at(ahead + 14, 0, ahead < -9 ? v + 8 : ahead < -6.5 ? v + 0.5 : v - 2, 0)
        // On the quarter, just behind his door; then across his back wheel.
        case 'pit': return p.bite ? at(ahead + 5, -p.side * 2.6, v + 5, 0) : at(ahead + 14, p.side * 2.5, v + max(-6, min(9, (-3.4 - ahead) * 1.2)), 0)
        // Beside each other down the road, and slower and slower once he is there.
        case 'left': case 'right': {
          if (!(u.lane?.t > p.t)) {
            const lane = (u.lane ??= { x: 0, z: 0, t: 0 }), r = p.chase.ahead(c, 24), off = (u.play === 'left' ? -0.5 : 0.5) * p.gap
            lane.t = p.t + 0.15
            if (r) { lane.x = r.x + cos(r.h) * off; lane.z = r.z + sin(r.h) * off } else { lane.x = c.x + sin(c.h) * 24; lane.z = c.z - cos(c.h) * 24 }
          }
          // Level with the other one.
          const o = p.units[u.play === 'left' ? 1 : 0].car, lag = f(c, o.x, o.z), near = p.on ? max(5, 11 - (p.t - p.near)) : 11
          if (p.on) p.near ??= p.t
          AIM.x = u.lane.x; AIM.z = u.lane.z; AIM.slow = near + max(-3, min(4, lag * 0.6)); AIM.room = 0
          return AIM
        }
        case 'pushLeft': return at(ahead + 14, -2.2, ahead > -6 ? v - 2 : v + 8, 0)
        case 'pushRight': return at(ahead + 14, 2.2, ahead > -6 ? v - 2 : v + 8, 0)
        case 'ram': {
          if (p.lock) { AIM.x = p.lock.x; AIM.z = p.lock.z } else { const d = dist(u, player), t = min(1.5, d / 60); if (d > 90) { if (!(u.lane?.t > p.t)) { const lane = (u.lane ??= { x: 0, z: 0, t: 0 }), r = p.chase.ahead(c, 24); lane.t = p.t + 0.15; lane.x = r?.x ?? player.x; lane.z = r?.z ?? player.z } AIM.x = u.lane.x; AIM.z = u.lane.z } else { AIM.x = player.x + player.vx * t; AIM.z = player.z + player.vz * t } }
          AIM.slow = p.lock ? RAM.last : RAM.speed; AIM.room = 0
          return AIM
        }
      }
      return null
    },
  }
  function start(player, chase) {
    let ids = []
    for (const id in PLAYS) if (chase.heat >= PLAYS[id].stars && (!plays.next || plays.next === id) && force[id](chase, player)) ids.push(id)
    if (!plays.next && ids.length > 1) ids = ids.filter((id) => id !== last)
    if (!ids.length) return
    if (ids.includes(plays.likes)) ids.push(plays.likes, plays.likes)
    const id = ids[Math.floor(random() * ids.length)]
    now = { id, phase: 'radio', t: 0, units: [], player, chase, side: 0, on: false, stuck: 0, bite: 0, hit: undefined, near: undefined, lock: null, strip: null, gap: 0, v: 0, h: 0, spun: false, lag: 0, touch: 0, vx: 0, vz: 0 }
    last = id
    plays.next = ''
    plays.news.push({ type: 'radio', id, side: 0 })
  }
  function end() {
    if (now) for (const u of now.units) { u.play = ''; u.led = false; u.brace = 1; if (u.lane) u.lane.t = 0; u.think = 0 }
    now = null
  }
  return plays
}
