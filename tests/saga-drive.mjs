// Plays the story drives in saga.js the way world.js runs them, with a bot at the wheel and no rendering:
// the same street tiles, car physics (handling.js), route planner (navigation.js), KSS pursuit and Copper
// Kings hunters (roam.js Pursuit), stop rules, bust, wreck and time limit. Traffic and pedestrians are left
// out, so a real drive has more in the way than this one.
//
//   node tests/saga-drive.mjs                    every drive once, the game's own pursuit seed
//   node tests/saga-drive.mjs all 6              every drive with six pursuit seeds
//   node tests/saga-drive.mjs convoy-hot 3       one drive, three seeds, with a log of hits, rams and news
//   ... --calm                                   no police and no hunters: is the route itself drivable?
//   ... --ghost                                  busts and wrecks are counted instead of ending the drive
//   ... --heat=4 --hunt=1 --limit=600            try other settings without editing saga.js
//
// A drive with stops is won at the last stop (slow under 9 m/s there); one without is won when the chase
// is lost. Both fail on a bust, a wreck, the hit squad boxing the car in, or the clock. saga.test.mjs runs
// every route in calm mode.
//
// The bot reads the route ahead and brakes for each bend from its radius, steers round units in its path,
// turns round when the route runs behind it, backs out when stuck, and in a chase with no stops runs for
// streets out of the units' sight (under cover while the helicopter is up). It is a weaker driver than a
// person in a chase: it cannot win the Act II drives 'closure' (7 stars) or 'ndlovu' (8) more than about
// one time in six, so its chase results measure how hard drives are against each other, not whether a
// person can win them. Measured 2026-12-18 on pack b4379e618f04, six seeds each (STORY.md has the table).
import { projection } from '../public/geo.js'
import { City, Pursuit, makeCar, drive, recover, street, TILE, wrap, clamp } from '../public/roam.js'
import { spec, stock } from '../public/model.js'
import { planLeg } from '../public/navigation.js'
import { missions } from '../public/saga.js'
import { actionAt } from '../public/missionbeats.js'
import { manifest, tile } from './tiles.mjs'

const { hypot, atan2, sin, cos, abs, min, max, floor, PI } = Math
const proj = projection(manifest.projection)
const COVER = {}
const STEP = 1 / 120
const WEATHER_GRIP = { clear: 1, cloudy: 1, rain: 0.72, storm: 0.72, snow: 0.45 }

// Streams tiles around the car as world.js does, and never drops them.
function streamer(city) {
  const loaded = new Set()
  return (x, z, r = 2) => {
    const tx = floor(x / TILE), ty = floor(-z / TILE)
    for (let i = tx - r; i <= tx + r; i++) for (let j = ty - r; j <= ty + r; j++) {
      const k = i + '_' + j
      if (loaded.has(k)) continue
      loaded.add(k)
      const t = tile(i, j)
      if (t) city.add(i, j, t)
    }
  }
}

// What a driver reads off the road in front: the point `ahead` metres along the route from the point on it
// nearest the car, and the fastest speed now that still lets the car brake (at `decel`) for every bend
// within 220 m. A bend's speed comes from its radius: heading change over a 24 m window.
function read(points, car, from, ahead, grip, decel = 7) {
  let best = Infinity, index = from
  for (let i = max(2, from - 6); i < min(points.length, from + 80); i += 2) {
    const ax = points[i - 2], az = points[i - 1], dx = points[i] - ax, dz = points[i + 1] - az
    const t = clamp(((car.x - ax) * dx + (car.z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1)
    const d = hypot(ax + t * dx - car.x, az + t * dz - car.z)
    if (d < best) { best = d; index = i }
  }
  // Resample the route ahead every 4 m.
  const xs = [car.x], zs = [car.z]
  let x = car.x, z = car.z, carry = 0
  for (let i = index; i < points.length && xs.length < 60; i += 2) {
    const px = points[i], pz = points[i + 1], d = hypot(px - x, pz - z)
    let u = 4 - carry
    while (u <= d && xs.length < 60) { xs.push(x + ((px - x) * u) / d); zs.push(z + ((pz - z) * u) / d); u += 4 }
    carry = d - (u - 4)
    x = px; z = pz
  }
  if (xs.length < 2) { xs.push(x); zs.push(z) }
  const k = clamp(Math.round(ahead / 4), 1, xs.length - 1)
  const aim = { x: xs[k], z: zs[k] }
  let limit = Infinity
  const heading = (i) => atan2(xs[i + 1] - xs[i], -(zs[i + 1] - zs[i]))
  for (let i = 3; i + 3 < xs.length; i++) {
    const turn = abs(wrap(heading(i) - heading(i - 3)))
    if (turn < 0.05) continue
    const radius = 12 / turn // 12 m of road turning by `turn`
    const corner = clamp(Math.sqrt(grip * 9.8 * radius) * 0.95, 6, 60)
    limit = min(limit, Math.sqrt(corner * corner + 2 * decel * max(0, (i - 3) * 4 - 4)))
  }
  // The route ends at a stop or a turn the bot cannot see past yet: arrive at walking pace.
  if (xs.length < 60) limit = min(limit, Math.sqrt(36 + 2 * decel * max(0, (xs.length - 2) * 4 - 6)))
  return { aim, limit, off: best, index }
}

// Something overhead, as the helicopter judges it: a bridge deck, a tunnel roof, a canopy.
function coverAt(city) {
  return (p) => {
    const over = city.surface(p.x, p.z, Infinity, COVER)
    const y = Number.isFinite(p.y) ? p.y : city.surface(p.x, p.z, -Infinity, {}).y
    return max(over.y, over.cover ?? 0) > y + 2.5
  }
}

export async function playMission(id, { seed = 11, vehicle = null, log = false, ghost = false, calm = false, set = {} } = {}) {
  // id: a saga mission id, or a mission-shaped object ({ start, stops, limit, ... }) such as a sprint course.
  const base = typeof id === 'object' ? id : missions[id]
  if (typeof id === 'object') id = id.id ?? 'course'
  const m = calm ? { ...base, heat: 0, hunt: 0, taken: false } : { ...base, ...set }
  if (!m) throw Error('no mission ' + id)
  const city = new City()
  city.scenery = false
  const load = streamer(city)
  const covered = coverAt(city)
  const [sx, sz] = proj.world(m.start[0], m.start[1])
  load(sx, sz, 3)
  const start = city.nearestRoad(sx, sz, 60)
  // The mission's third start coordinate is the heading in degrees, as world.js reads it.
  const car = makeCar(start.x, start.z, m.start[2] !== undefined ? (m.start[2] * PI) / 180 : start.h)
  car.y = start.y
  const build = { ...stock, vehicle: m.vehicle ?? vehicle ?? 2 }
  const s = street(spec(build))
  const env = { grip: WEATHER_GRIP[m.weather ?? 'clear'] ?? 1, dt: STEP }
  const chase = new Pursuit(city, seed)
  const hunters = new Pursuit(city, 23 + seed, { civil: true })
  // m.legs: legs already planned (freeway.js plan, world coordinates), as a race lays them out. The bot
  // follows them as a player follows the gold line, and plans its own way back only once it strays.
  const fixed = m.legs ? [...m.legs] : null
  const stops = fixed ? fixed.map((l) => [...l.stop]) : (m.stops ?? []).map(([name, la, lo]) => [name, ...proj.world(la, lo)])
  const readTile = async (x, y) => tile(x, y)
  // Some stops have something to do (missionbeats.js): the car stands still there until it is done.
  let made = 0, held = 0, spot = null
  let step = 0, time = 0, route = null, cursor = 2, wander = null, wanderAt = -1e9, hiding = false
  let stuck = 0, backing = 0, lock = 0, recovers = 0, metres = 0, peak = 0, busts = 0, boxes = 0, wrecks = 0, lost = null, rams = 0
  const out = (won, why) => ({ id, seed, won, why, time: Math.round(time), limit: m.limit, peak, damage: +car.damage.toFixed(2), recovers, km: +(metres / 1000).toFixed(1), heat: +chase.heat.toFixed(1), ...(ghost ? { busts, boxes, wrecks, lost } : {}) })
  async function plan(to, fresh = false) {
    const given = !fresh && fixed?.find((l) => l.stop[0] === to[0])
    if (given) { cursor = 2; return given }
    const leg = await planLeg({ x: car.x, z: car.z }, to, readTile).catch(() => null)
    cursor = 2
    return leg
  }
  if (m.heat) chase.raise(m.heat, max(5, m.heat))
  if (m.hunt) hunters.raise(m.hunt)
  chase.taken = !!m.taken
  if (stops.length) {
    route = await plan(stops[0])
    if (!route) return out(false, 'no route to ' + stops[0][0])
    stops[0] = route.stop
  }
  while (true) {
    // Every half second: stream tiles, check the stop, and (in a chase with no stops) pick where to run.
    if (step % 60 === 0) {
      load(car.x, car.z)
      if (stops.length) {
        const [name, x, z] = stops[0]
        const d = hypot(x - car.x, z - car.z), act = actionAt(id, made)
        if (act && d < 22) held += car.speed < 2 ? 0.5 : 0
        if (d < 22 && (act ? held >= act.hold : car.speed < 9 || stops.length > 1)) {
          made++
          held = 0
          if (log) console.log(`  ${time.toFixed(0)} s  ${name}`)
          stops.shift()
          if (!stops.length) return out(true, 'last stop')
          route = await plan(stops[0])
          if (!route) return out(false, 'no route to ' + stops[0][0])
          stops[0] = route.stop
        } else if (route && read(route.points, car, cursor, 0, 0).off > 45) {
          route = (await plan(stops[0], true)) ?? route
        }
      } else {
        // Lose the chase as a person would: get out of sight. Pick a street out of the units' line of sight and
        // away from them, under cover while the helicopter is up, and wait there if nobody is close.
        const units = chase.units.filter((u) => !u.firm).map((u) => u.car).concat(m.hunt ? hunters.units.map((u) => u.car) : [])
        const near = units.reduce((d, u) => min(d, hypot(u.x - car.x, u.z - car.z)), Infinity)
        const air = chase.air.on
        const there = wander && hypot(wander.stop[1] - car.x, wander.stop[2] - car.z) < 30
        hiding = there && covered(car) && air && near > 120
        if (!hiding && (!wander || there || time - wanderAt > 20 || (chase.seen && time - wanderAt > 6))) {
          const picks = []
          for (let i = 0; i < 18; i++)
            for (const r of [260, 480, 760]) {
              const h = (i / 18) * 2 * PI
              const at = city.nearestRoad(car.x + sin(h) * r, car.z - cos(h) * r, 120, (e) => !e.dead && e.kind < 10)
              if (!at) continue
              let score = -0.25 * r, hidden = true
              for (const u of units) {
                const d = hypot(u.x - at.x, u.z - at.z)
                score += min(d, 900) / max(1, units.length)
                if (d < 220 && !city.blocked(u.x, u.z, at.x, at.z)) hidden = false
                // A unit between the car and the pick: driving there means driving at it.
                const ux = u.x - car.x, uz = u.z - car.z, along = (ux * sin(h) - uz * cos(h)) / r
                if (along > 0 && along < 1 && abs(ux * cos(h) + uz * sin(h)) < 70) score -= 600
              }
              if (hidden) score += 400
              if (air && covered(at)) score += 700
              picks.push({ at, score })
            }
          picks.sort((p, q) => q.score - p.score)
          for (const p of picks.slice(0, 4)) {
            const leg = await plan(['away', p.at.x, p.at.z])
            if (leg) { wander = leg; route = leg; wanderAt = time; break }
          }
        }
      }
      if (!stops.length && chase.heat === 0 && time > 3) return out(true, 'chase lost')
    }
    // The bot's hands and feet.
    const input = { gas: 1, brake: 0, dir: 0, hand: false, boost: false }
    // At a stop with something to do, brake and stand.
    const standing = stops.length > 0 && !!actionAt(id, made) && hypot(stops[0][1] - car.x, stops[0][2] - car.z) < 20
    if (standing) { input.gas = 0; if (car.speed > 0.8) input.brake = 1; else input.hand = true }
    else if (hiding) { input.gas = 0; input.brake = 1 }
    else if (route) {
      const r = read(route.points, car, cursor, clamp(6 + car.speed * 0.45, 8, 24), 0.7 * env.grip)
      cursor = r.index
      const err = wrap(atan2(r.aim.x - car.x, -(r.aim.z - car.z)) - car.h)
      input.dir = clamp(err * 2.2, -1, 1)
      const want = min(s.top, r.limit)
      // The route runs behind the car: stop and back round, as in a three-point turn.
      if (abs(err) > 1.9 && backing <= 0) { backing = 1.4; lock = err > 0 ? -1 : 1 }
      if (car.speed > want + 1) { input.gas = 0; input.brake = clamp((car.speed - want) / 5, 0.3, 1) }
      else if (abs(err) > 0.8) input.gas = 0.4
      input.boost = r.limit > s.top + 8 && abs(err) < 0.08 && car.speed > 12 && car.damage < 0.6
    }
    // Steer round any unit in the way, as a driver would, and ease off when one is right ahead.
    if (route && !hiding && !standing) {
      const fx = sin(car.h), fz = -cos(car.h), rx = cos(car.h), rz = sin(car.h)
      for (const u of chase.units.concat(m.hunt ? hunters.units : [])) {
        const dx = u.car.x - car.x, dz = u.car.z - car.z, ahead = dx * fx + dz * fz, lat = dx * rx + dz * rz
        if (ahead < 2 || ahead > 10 + car.speed * 1.2 || abs(lat) > 3.4) continue
        const push = 1 - abs(lat) / 3.4
        input.dir = clamp(input.dir + (lat > 0 ? -1 : 1) * push * 1.3, -1, 1)
        if (abs(lat) < 1.6 && ahead < 14) { input.gas = min(input.gas, 0.3); input.boost = false }
      }
    }
    // Stuck against something: back out on full lock, then try again; after a while, recover to the road (R).
    if (backing > 0) {
      backing -= STEP
      Object.assign(input, { gas: 0, brake: 1, dir: lock, boost: false })
    } else if (car.speed < 1.2 && input.gas > 0 && !hiding) {
      stuck += STEP
      if (stuck > 1.5) { backing = 1.1; lock = input.dir >= 0 ? -1 : 1 }
      if (stuck > 7) { recover(car, city); recovers++; stuck = 0; cursor = 2 }
    } else stuck = max(0, stuck - STEP * 2)
    // Backing out keeps `stuck` low, so shuffling to and fro on one spot for 12 s counts as stuck too.
    if (hiding || standing || !route || !spot || hypot(car.x - spot.x, car.z - spot.z) > 12) spot = { x: car.x, z: car.z, t: time }
    else if (time - spot.t > 12) { recover(car, city); recovers++; stuck = backing = 0; cursor = 2; spot = null }
    const px = car.x, pz = car.z, hurt = car.damage, sp = car.speed
    drive(car, input, s, env, city)
    if (log && car.damage - hurt > 0.02) console.log(`  ${time.toFixed(1)} s hit +${(car.damage - hurt).toFixed(2)} at ${sp.toFixed(1)} m/s, impact ${car.impact.toFixed(1)}, wall ${!!car.wall}, off ${car.off}, dir ${input.dir.toFixed(2)} brake ${input.brake.toFixed(2)}, ${chase.units.length} units`)
    metres += hypot(car.x - px, car.z - pz)
    chase.taken = !!m.taken
    const before = car.damage
    chase.update(STEP, car, s, env)
    if (log && car.damage - before > 0.02) console.log(`  ${time.toFixed(1)} s RAM +${(car.damage - before).toFixed(2)} at ${car.speed.toFixed(1)} m/s, heat ${chase.heat.toFixed(1)}, units ${chase.units.map((u) => u.kind ?? 'firm').join(',')}`)
    if (log && chase.news.length) console.log(`  ${time.toFixed(1)} s news ${chase.news.join(',')}`)
    chase.news.length = 0
    peak = max(peak, floor(chase.heat))
    if (m.hunt) {
      hunters.heat = m.hunt
      hunters.unseen = 0
      hunters.update(STEP, car, s, env)
      hunters.news.length = 0
      if (hunters.busted) {
        if (!ghost) return out(false, 'boxed in by the hit squad')
        boxes++; hunters.busted = false; hunters.held = 0; hunters.clear?.(); hunters.raise(m.hunt)
      }
    }
    if (chase.busted) {
      if (!ghost) return out(false, 'pulled over')
      busts++; chase.busted = false; chase.held = 0
    }
    if (car.damage >= 1) {
      if (!ghost) return out(false, 'wrecked')
      wrecks++; car.damage = 0.35
    }
    if (lost === null && peak > 0 && chase.heat === 0) lost = Math.round(time)
    if (car.wet) return out(false, 'drove into water')
    time += STEP
    step++
    if (log && step % (time < 40 ? 240 : 2400) === 0) console.log(`  ${time.toFixed(0)} s at ${car.x.toFixed(0)},${car.z.toFixed(0)} v ${car.speed.toFixed(1)} dmg ${car.damage.toFixed(2)} heat ${chase.heat.toFixed(1)} stops ${stops.length} stuck ${stuck.toFixed(1)} recovers ${recovers} route ${route ? 'yes' : 'no'} units ${chase.units.length}`)
    if (time > m.limit) return out(false, 'out of time' + (stops.length ? ', ' + stops.length + ' stop(s) left' : ', heat ' + chase.heat.toFixed(1)))
  }
}

if (import.meta.url === 'file://' + process.argv[1] || process.argv[1]?.endsWith('saga-drive.mjs')) {
  const ghost = process.argv.includes('--ghost'), calm = process.argv.includes('--calm')
  // --heat=4 --hunt=1: try a drive at other settings without editing saga.js
  const set = Object.fromEntries(process.argv.filter((a) => /^--(heat|hunt|limit)=\d+$/.test(a)).map((a) => [a.slice(2).split('=')[0], +a.split('=')[1]]))
  const [only, seeds = '1'] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  const ids = only && only !== 'all' ? [only] : Object.keys(missions)
  for (const id of ids)
    for (let k = 0; k < Number(seeds); k++) {
      const t0 = Date.now()
      const r = await playMission(id, { seed: 11 + k * 6, log: !!only && only !== 'all', ghost, calm, set })
      console.log(JSON.stringify(r), ((Date.now() - t0) / 1000).toFixed(1) + ' s real')
    }
}
