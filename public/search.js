// Losing the police, and being looked for. Without this the units of a chase (roam.js Pursuit) always know where the
// car is; with it they know what they have seen. Pure logic: Pursuit asks it, world.js never has to.
//
//   chase.search = createSearch({ random })       null, as for story chases, hit squads and angry drivers: as it always was
//
// Three states. 'hot': a unit has the car in view, and the radio tells the others. 'search': nobody has seen it for a
// moment. They know the last place, which way it went and how fast, so it is somewhere in a ring that grows; each unit
// combs its own part of it, from three stars two of them wait at the ways out, and the helicopter circles outwards.
// 'cold': the stars are gone and they are driving home.
//
//   search.scale          how far they see, times the ordinary (sightScale), set by the host
//   search.now            the car as it looks: { vehicle, paint, plate }, set by the host
//   search.within(c, dx, dz, d2)     could the unit's car c see something at (dx, dz) from it, but for walls: a cone ahead,
//                         and all round when close
//   search.step(dt, seen, near, player, chase)    each step, after the units have looked. near: somebody is close enough to
//                         describe the car
//   search.goal(u, chase) where a unit drives: { x, z, hold, rush }, the same object as long as it goes there
//   search.sweep(dt)      where the helicopter flies: { x, z }
//   search.rate           how many times faster the stars fall: twice outside the ring
//   search.state, ring { x, z, r }, last { x, z, h, v }, losses, ghost (lost them once and was never seen again)
//   search.known          the description they have, or null; search.same { vehicle, paint, plate }: what of it is still true
//   search.over           how the chase before this moment ended for them: { known, ghost }, until the next one
//   coldIn(chase)         seconds until the stars are gone if nobody sees him now
//
//   const wanted = createDescription(storage)     what every patrol was told about the car, for a day of the game
//     wanted.put(car, hours)    wanted.fits(car, hours)   wanted.get(hours)   wanted.forget()
//
// None of it makes a chase harder than it was: they see as far as before with the lights on and in dry weather, and no
// longer all round, through walls or from the other side of town.
const { sin, cos, min, max, hypot, sqrt, PI } = Math

export const SIGHT = { reach: 220, cone: cos((70 * PI) / 180), close: 60, cover: 18, night: 0.6, dead: 0.45, rain: 0.8, storm: 0.65, snow: 0.6 }
export const RING = { start: 60, grow: 0.7, slow: 6, most: 900, out: 2 } // m, share of his speed, at least this fast, m, how much faster the stars fall outside
export const LOST = 1.5 // seconds out of sight before they have lost him
export const LOOK = { near: 60, seconds: 3 } // to take down what the car looks like
export const POST = { stars: 3, near: 200, far: 520 } // the cars that wait at the ways out
const TURN = 14 // seconds before a unit looks somewhere else
export const COMB = 23 // m/s: combing a street is slower than chasing down it

// How far they see. night 0 to 1; lit: the streetlights work here; lights: his own headlights are on, and give him away.
export function sightScale({ night = 0, lit = true, lights = true, weather = 'clear' } = {}) {
  const dark = lights ? 1 : 1 - (1 - (lit ? SIGHT.night : SIGHT.dead)) * min(1, max(0, night))
  return dark * (weather === 'rain' ? SIGHT.rain : weather === 'storm' ? SIGHT.storm : weather === 'snow' ? SIGHT.snow : 1)
}

export function coldIn(chase) {
  let heat = chase.heat
  if (!(heat > 0)) return 0
  const rate = (chase.jammed > 0 ? 2 : 1) * (chase.search?.rate ?? 1), level = Math.floor(heat)
  let t = level >= 1 ? max(0, 8 + min(level, 5) - chase.unseen) : 0
  for (let l = level; l >= 1; l--) { t += ((heat - l) * (4 + 1.5 * l)) / rate; heat = l }
  // Below one star the units drive home, and the last of it goes by itself.
  return t + heat * 5
}

const PARTS = ['vehicle', 'paint', 'plate']
export const differs = (a, b) => (a && b ? PARTS.reduce((n, k) => n + (a[k] !== b[k] ? 1 : 0), 0) : 0)

export function createSearch({ random = Math.random } = {}) {
  let near = 0, away = 0, turn = 0, reach = 0, told = 0, met = false, ringStalled = 0
  const spot = { x: 0, z: 0 }
  const search = {
    scale: 1, now: null, over: null, state: 'none', known: null, losses: 0, t: 0, rate: 1,
    ring: { x: 0, z: 0, r: 0 }, last: { x: 0, z: 0, h: 0, v: 0 }, same: { vehicle: true, paint: true, plate: true },
    get hunting() { return search.state === 'search' },
    get ghost() { return search.losses === 1 },
    get ringStalled() { return ringStalled },
    stallRing(seconds = 18) { ringStalled = max(ringStalled, Number.isFinite(+seconds) ? max(0, +seconds) : 0); return ringStalled },
    flipPlate(plate, { seen = false } = {}) {
      if (search.now && typeof plate === 'string') search.now = { ...search.now, plate }
      compare()
      if (!seen && search.known && search.state === 'search' && differs(search.known, search.now) >= 2) {
        search.state = 'cold'
        return true
      }
      return !search.same.plate
    },
    reset() {
      Object.assign(search, { state: 'none', over: null, known: null, losses: 0, t: 0, rate: 1 })
      search.ring.r = 0
      near = away = turn = reach = told = ringStalled = 0
      met = false
    },
    within(c, dx, dz, d2) {
      const r = SIGHT.reach * search.scale
      if (d2 > r * r) return false
      const all = min(SIGHT.close, r)
      return d2 < all * all || sin(c.h) * dx - cos(c.h) * dz > SIGHT.cone * sqrt(d2)
    },
    // The stars have run out: heat is what is left of the last one.
    idle(heat) {
      if (search.state === 'none') return
      if (heat > 0) { search.state = 'cold'; return }
      const over = { known: search.known, ghost: search.ghost }
      search.reset()
      search.over = over
    },
    step(dt, seen, close, player, chase) {
      const { last, ring } = search
      if (seen) {
        search.state = 'hot'
        // A call that says where he is, is not a car that has seen him.
        if (chase.seen) met = true
        away = 0
        search.rate = 1
        last.x = player.x; last.z = player.z; last.h = player.speed > 2 ? Math.atan2(player.vx, -player.vz) : player.h; last.v = player.speed
        near = close ? near + dt : max(0, near - dt * 0.25)
        if (near >= LOOK.seconds && search.now) { near = LOOK.seconds; if (!search.known || differs(search.known, search.now)) search.known = { ...search.now } }
      } else if (search.state !== 'search') {
        if ((away += dt) >= LOST) lose(chase)
      }
      compare()
      if (ringStalled > 0) ringStalled = max(0, ringStalled - dt)
      if (chase?.ringStalled > 0) chase.ringStalled = max(0, chase.ringStalled - dt)
      if (search.state !== 'search') return
      const stalled = ringStalled > 0 || (chase?.ringStalled ?? 0) > 0
      if (!stalled) {
        search.t += dt
        ring.r = min(RING.most, RING.start + search.t * RING.grow * max(RING.slow, last.v))
      }
      const dx = player.x - ring.x, dz = player.z - ring.z
      search.rate = dx * dx + dz * dz > ring.r * ring.r ? RING.out : 1
      // They are looking for a car that is not on the road any more.
      if (differs(search.known, search.now) >= 2) { chase.heat = min(chase.heat, 0.01); search.state = 'cold' }
    },
    goal(u, chase) {
      const g = (u.hunt ??= { x: 0, z: 0, hold: false, rush: false, t: 0, turn: -1, n: 0 }), { ring, last } = search
      const dx = u.car.x - g.x, dz = u.car.z - g.z, there = dx * dx + dz * dz < 900
      if (g.turn === told && !(search.t > g.t || (there && !g.hold))) return g
      const first = g.turn !== told
      if (first) { g.turn = told; g.n = 0 }
      const k = u.sector ?? 0, n = max(1, reach)
      g.hold = g.rush = false
      g.t = search.t + TURN
      if (k === 0 && first) { g.x = last.x; g.z = last.z; g.rush = true }
      else if ((k === 1 || k === 2) && n >= 3 && chase.heat >= POST.stars) {
        // At the ways out: the way he was going, and the one across it.
        const a = last.h + (k === 1 ? 0 : (told % 2 ? 1 : -1) * 1.9), d = min(POST.far, max(POST.near, ring.r * 1.1 + 40))
        g.x = last.x + sin(a) * d; g.z = last.z - cos(a) * d
        g.hold = true; g.rush = first
      } else {
        // A slice of the ring each, further out every time.
        const a = last.h + ((k + (random() - 0.5) * 0.8) / n) * 2 * PI, d = max(35, ring.r * min(0.95, 0.35 + 0.2 * g.n + 0.25 * random()))
        g.x = last.x + sin(a) * d; g.z = last.z - cos(a) * d
      }
      g.n++
      u.think = 0
      return g
    },
    sweep(dt) {
      turn += dt * 0.55
      const d = 30 + ((turn * 26) % max(120, search.ring.r * 0.85))
      spot.x = search.ring.x + sin(turn) * d; spot.z = search.ring.z - cos(turn) * d
      return spot
    },
  }
  function lose(chase) {
    search.state = 'search'
    if (met) search.losses++
    met = false
    search.t = 0
    told++
    turn = 0
    Object.assign(search.ring, { x: search.last.x, z: search.last.z, r: RING.start })
    reach = 0
    for (const u of chase.units) if (u.role !== 3) u.sector = reach++
  }
  function compare() {
    const { known, now, same } = search
    for (const k of PARTS) same[k] = !known || !now || known[k] === now[k]
  }
  return search
}

// What the patrols were told after a big chase, for a day of the game.
export const DESCRIPTION_KEY = 'need-for-kassie:description:1'
export const DESCRIBED = { stars: 3, hours: 24, read: 5 } // from this many stars; how long; seconds a patrol needs to be sure
export function createDescription(storage) {
  let s = null
  try {
    const v = JSON.parse(storage?.getItem(DESCRIPTION_KEY) ?? 'null')
    if (v && Number.isInteger(v.vehicle) && Number.isInteger(v.paint) && typeof v.plate === 'string' && Number.isFinite(v.until)) s = { vehicle: v.vehicle, paint: v.paint, plate: v.plate, until: v.until }
  } catch {}
  const save = () => { try { storage?.setItem(DESCRIPTION_KEY, JSON.stringify(s)) } catch {} }
  const wanted = {
    // hours: the calendar's, counted from its first day. A clock set back does not keep it for ever.
    get(hours) { if (s && (hours >= s.until || s.until - hours > DESCRIBED.hours)) wanted.forget(); return s },
    put(car, hours) { s = { vehicle: car.vehicle, paint: car.paint, plate: car.plate, until: hours + DESCRIBED.hours }; save() },
    fits: (car, hours) => !!wanted.get(hours) && differs(s, car) < 2,
    scrub(mode = 'plate') {
      if (!s) return false
      if (mode === 'full') { wanted.forget(); return true }
      s = { ...s, plate: '' }
      save()
      return true
    },
    forget() { if (s) { s = null; save() } },
  }
  return wanted
}

// For tests/getaway.mjs: a chase as the open world has it.
export const simulated = (chase, car, random) => { chase.search = createSearch({ random }) }
