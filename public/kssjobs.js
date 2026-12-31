// The ten KSS jobs on the street. bluework.js has their numbers and what is said, jobkit.js the parts they share with
// other work. Each sets its scene and hands begin() a run(dt, job) of its own (features.js).
//   const jobs = createKssJobs(h, { side, light, props, heard, extra, away })
//     light  { on, hold(on) }   the dash light (kss.js)     heard(kind)   something reaches the captain (blueside.js suspect)
//     extra(id)   a share on top of the pay                 away(network) its boss is not on the road
//   await jobs.start(id)      true when it has begun; false (and said why) when there is no place for it here
//   jobs.frame(dt)            what stays on the street after a job, until he has driven off
//   jobs.ended(won)           puts everything away          jobs.marks()   lookouts, for the map          jobs.dispose()
import { kerb, beyond, lead, metres, point, createRunaway, createUnstick } from './jobkit.js'
import { WORK, TEAM, DUTY, payFor, target, createNoise, createShare, tooBusy } from './bluework.js'
import { at as onLine } from './freeway.js'
import { City } from './roam.js'
import { hold, release } from './signals.js'
import { buildUnit } from './units3d.js'

const { sin, cos, hypot, atan2, abs, min, max, round, floor, ceil, sqrt, PI } = Math
const wrap = (a) => atan2(sin(a), cos(a)), clamp = (v, a, b) => min(b, max(a, v))
const COP = { figure: 'guard', top: 0x1f3557, legs: 0x1a2233 }, WITNESS = { figure: 'elder', top: 0xe8e0cc, legs: 0x3a3d44 }
const BLUE = '#5fb4ff'
const EYE = 7.7, BEHIND = 14 // metres behind him: where the chase camera is (world.js), and where a car is out of its way
const cap = (s) => s[0].toUpperCase() + s.slice(1)
const pips = (share, of = 5) => { const n = clamp(ceil(share * of - 0.01), 0, of); return '▮'.repeat(n) + '▯'.repeat(of - n) }
const pc = (share) => '+' + round(share * 100) + '%'
const a = (name) => (/^[aeiou]/i.test(name) ? 'an ' : 'a ') + name
const ten = (n) => round(n / 10) * 10

export function createKssJobs(h, { side, light, props, heard, extra = () => 0, away = () => false }) {
  const { car, actors, nets, walkers, city } = h
  const rand = () => h.random(), pick = (list) => list[floor(rand() * list.length) % list.length]
  let work = null, serial = 0, scene = null, shut = false
  // left: cars of a job that is over. tried: places looked at for the one that is about to start.
  const left = [], tried = new Set()

  // ---- places -------------------------------------------------------------------------------------------------
  const far = (p, from = car) => hypot(p.x - from.x, p.z - from.z)
  // From a car: metres to its right (negative: left) and ahead of its middle.
  const beside = (c, right, ahead = 0) => ({ x: c.x + cos(c.h) * right + sin(c.h) * ahead, z: c.z + sin(c.h) * right - cos(c.h) * ahead })
  // A suburb about so far off, for something that no map shows: 'The clinic' in it, or whatever it is called.
  function somewhere(distance, from = car, what = '') {
    const p = h.place(distance)
    return p && h.routable(from, p) && far(p, from) > 500 ? { ...p, d: far(p, from), ...(what && { name: what + ' in ' + (h.suburbAt(p.x, p.z)?.[0] ?? p.name) }) } : null
  }
  // Where a network keeps its things: a front of its own, still open for business, when there is one so far from here,
  // or else a place of the same sort in some suburb.
  function den(network, near, most, kinds = null) {
    let best = null, score = Infinity
    for (const f of nets.list.find((n) => n.id === network).fronts) {
      const d = far(f)
      if (f.raided || tried.has(f.id) || d < near || d > most || (kinds && !kinds.includes(f.kind)) || !h.routable(car, f)) continue
      const s = d * (0.7 + 0.6 * rand())
      if (s < score) { score = s; best = { x: f.x, z: f.z, d, front: f.id, name: cap(f.label), label: 'the ' + f.label } }
    }
    if (best) { tried.add(best.front); return best }
    const p = somewhere((near + most) / 2), kind = pick(kinds ?? h.NET[network].fronts)
    return p && { x: p.x, z: p.z, d: p.d, name: cap(kind) + ' in ' + p.name, label: 'a ' + kind + ' in ' + p.name }
  }
  // A mapped place of a kind, called by its suburb.
  function mapped(kind, name, near, most, from = car) {
    let best = null, score = Infinity
    for (const [label, k, x, y] of h.manifest.pois) {
      if (k !== kind || tried.has(label) || (kind === 'hospital' && !/hospital|clinic/i.test(label))) continue
      const p = { x, z: -y }, d = far(p, from)
      if (d < near || d > most || !h.routable(from, p)) continue
      const s = d * (0.7 + 0.6 * rand())
      if (s < score) { score = s; best = { ...p, d, label, name: name + ' in ' + (h.suburbAt(x, -y)?.[0] ?? h.manifest.name) } }
    }
    if (best) tried.add(best.label)
    return best
  }
  // The city is only loaded round the car. Its streets round somewhere further off, to find a spot there, and with
  // whole the buildings too: a host of its own for kerb().
  async function survey(p, reach, whole = false) {
    const cells = [], cell = (v) => floor(v / h.TILE)
    for (let x = cell(p.x - reach); x <= cell(p.x + reach); x++) for (let y = cell(-p.z - reach); y <= cell(-p.z + reach); y++) cells.push([x, y])
    if (cells.every(([x, y]) => city.has(x, y))) return h
    const there = new City()
    there.scenery = false
    for (const [x, y] of cells) {
      const data = await (whole ? h.readTile : h.readStreets)(x, y).catch(() => null)
      if (data) there.add(x, y, data)
    }
    return { city: there, F: h.F }
  }
  // Where to stop for it: at the edge of its street, and its door a few metres back from there. Null where there is none.
  // way: the heading he comes with, where it is known, for the right side of the road.
  async function doorstep(p, way = null, back = 8) {
    const o = { out: -1.5, kinds: [3, 7], blocked: true, reach: 120, length: 20 }
    let there = await survey(p, 130), at = kerb(there, p.x, p.z, o)
    if (!at) { there = await survey(p, 300); at = kerb(there, p.x, p.z, { ...o, kinds: [2, 8], reach: 290, length: 12 }) }
    if (at && way !== null && cos(at.h - way) < 0 && !(at.e.flags & h.F.oneway)) at = kerb(there, at.x, at.z, { ...o, side: -1, kinds: [2, 8], reach: 30, length: 12 }) ?? at
    return at && { ...at, door: { x: at.x - cos(at.h) * back, z: at.z - sin(at.h) * back } }
  }
  // Whether there is a way along the streets from where he is to every one of them.
  async function open(stops) {
    let from = { x: car.x, z: car.z }
    for (const [name, x, z] of stops) {
      if (!await h.planLeg(from, [name, x, z]).catch(() => null)) return false
      from = { x, z }
    }
    return true
  }
  // A street so many metres ahead of him, for something to start on.
  function ahead(d, kinds = 8) {
    const r = city.nearestRoad(car.x + sin(car.h) * d, car.z - cos(car.h) * d, 140, (e) => !e.dead && e.kind < kinds && e.len > 30)
    return r && { x: r.x, z: r.z, y: r.y, h: cos(r.h - car.h) >= 0 || r.e.flags & h.F.oneway ? r.h : r.h + PI }
  }
  const timeFor = (d, pace, more = 30) => more + (d * 1.5) / pace

  // ---- people and cars ------------------------------------------------------------------------------------------
  const send = (path, o) => { const e = city.nearestRoad(path[0].x, path[0].z, 70, (r) => !r.dead)?.e; return e ? walkers.send(e, path, o) : null }
  // An officer out of a car, n-th of them: round the car, to the door, in.
  function officer(c, n, door, o = {}) {
    const s = n % 2 ? 1 : -1, spread = ((n % 3) - 1) * 0.9
    return send([beside(c, s * (c.hw + 0.55), n % 4 < 2 ? 0.5 : -0.7), beside(c, s * (c.hw + 1.3), n % 4 < 2 ? 0.8 : -1), { x: door.x + spread, z: door.z + spread, run: true }], { ...COP, leaves: true, ...o })
  }
  const add = (o) => actors.add({ ...o, id: 'kss-' + o.id + '-' + ++serial }), runaway = (o) => createRunaway(h, { ...o, id: 'kss-' + o.id + '-' + ++serial })
  // A car in one dark colour with smoked glass, as the people are driven who do not want to be looked at (cars3d.js covert).
  const dark = (vehicle, colour) => ({ vehicle, build: { paint: 7 }, look: () => h.buildCar({ ...h.stock, vehicle, rims: 1, finish: 1 }, { detail: h.low ? 0 : 1, covert: colour }) })
  const kss = (o) => add({ name: 'KSS', vehicle: 5, build: { ...h.stock, vehicle: 5, paint: 7, glow: 0 }, colour: BLUE, ...o })
  const tactical = { name: 'KSS Tactical', vehicle: 7, build: { ...h.stock, vehicle: 7, paint: 7, glow: 0 }, look: () => buildUnit('tactical', { detail: h.low ? 0 : 1 }) ?? h.buildCar({ ...h.stock, vehicle: 7, paint: 7, glow: 0 }, { detail: 1 }) }
  // A place on the road behind a car, facing its way.
  function behind(c, metresBack) {
    const r = city.roadAlong(c.x - sin(c.h) * metresBack, c.z + cos(c.h) * metresBack, c.h, 16)
    return r && !city.blocked(r.x, r.z, c.x, c.z) ? { x: r.x, z: r.z, y: r.y, h: cos(r.h - c.h) >= 0 ? r.h : r.h + PI } : null
  }
  // Drives to a place, which may move at some speed, and stands there: a.there.
  const comesTo = (place, top = 16, pace = () => 0) => (dt, a) => {
    const k = a.car, i = a.input, to = place(a), d = hypot(to.x - k.x, to.z - k.z), err = wrap(atan2(to.x - k.x, -(to.z - k.z)) - k.h)
    const there = d < 3 || (abs(err) > 1.5 && d < 14), want = there ? 0 : min(top, pace() + sqrt(9 * max(0, d - 1.5)))
    i.dir = there ? 0 : clamp(err * 2.2, -1, 1)
    i.gas = k.speed < want - 0.5 ? 0.8 : 0
    i.brake = k.speed > want + 0.5 && k.speed > 0.6 ? 0.7 : 0
    i.hand = there && k.speed < 1
    a.there = there && k.speed < 1
  }
  // One that drives a line, which ends at some corner, goes to its place by itself from where it can see it.
  function park(a, place) {
    if (!a || a.gone || a.mode !== 'line') return
    const k = a.car, to = place(a)
    if (far(to, k) < 60 && !city.blocked(k.x, k.z, to.x, to.z)) { a.mode = 'drive'; a.think = comesTo(place) }
  }
  // Where a car that comes for somebody stops: just behind his, or in front of it when it meets him. Well clear of the
  // player where that is his place or the one his camera looks from: a van there is all he would see of an arrest.
  const nextTo = (c, room) => (a) => {
    const way = c.speed < 2 && (a.car.x - c.x) * sin(c.h) - (a.car.z - c.z) * cos(c.h) > 2 ? 1 : -1
    const p = beside(c, 0, way * room), clear = way * max(room, BEHIND)
    return far(p) < 8 || far(p, beside(car, 0, -EYE)) < 8 ? { x: car.x + sin(c.h) * clear, z: car.z - cos(c.h) * clear } : p
  }
  // A KSS car that comes straight up the street after somebody, with its lights on.
  function chaser(c, { heavy = false, from = 90, room = 9.5, top = 16 } = {}) {
    const at = [1, 0.8, 0.6, 0.45, 0.35].reduce((p, k) => p ?? behind(c, from * k), null)
    return at && kss({ id: 'help', ...(heavy && tactical), ...at, speed: max(c.speed, min(15, far(at, c) / 5)), siren: true, mode: 'drive', think: comesTo(nextTo(c, room), top, () => c.speed) })
  }
  // One that comes for an arrest, along the streets from round the corner where there is no straight way. takes: the man, or
  // the car, that its officers are for.
  async function summon(c, takes, heavy = false) {
    let a = chaser(c, { heavy })
    for (const turn of [PI, 2.2, -2.2, 1.4, -1.4, 0]) {
      if (a) break
      const r = city.nearestRoad(c.x + sin(c.h + turn) * 110, c.z - cos(c.h + turn) * 110, 50, (e) => !e.dead && e.kind < 9)
      const line = r && far(r) > 60 && await actors.line({ x: r.x, z: r.z }, { x: c.x, z: c.z })
      if (shut) return
      if (!line || line.len < 40 || line.len > 400) continue
      const p = onLine(line, 1, -1.7)
      a = kss({ id: 'help', ...(heavy && tactical), x: p.x, z: p.z, h: p.h, speed: 12, siren: true })
      a.follow(line, { s: 1, off: -1.7, corner: 0.95, passes: true })
      cruise(a, 18)
    }
    if (!a) return
    Object.assign(a, { takes, cops: 0, idles: 0, place: nextTo(c, 9.5) })
    if (!work) left.push({ a, t: h.now })
  }
  // Two officers get out of it as soon as it stands there, or gets no further, also when the job is over by then: to the
  // man, or to the door of the car.
  function custody(dt) {
    for (const a of actors.list) {
      if (!a.takes || a.cops > 1) continue
      park(a, a.place)
      a.idles = a.car.speed < 1 && far(a.car, a.takes) < 45 ? a.idles + dt : 0
      // One that gets no further stays where it is, now that they are getting out of it.
      if (a.idles > 2 && !a.there) Object.assign(a, { mode: 'stand', there: true, rolls: 1 })
      if (a.there || a.arrived || a.idles > 2) officer(a.car, a.cops++, a.takes.hw ? beside(a.takes, a.takes.hw + 1, 0.2) : a.takes, { leaves: false })
    }
  }
  // How fast somebody who drives a line goes on it.
  const cruise = (a, v) => { if (a.driver) a.driver.pace = max(0.001, v / a.tune.top) }
  // The way he drives with others, and how far down it he is: { line, s }. Streets of his own are a new way for them too,
  // from where he is by then.
  function course(line, to) {
    const c = { line, s: 0, off: 0, turns: 0 }
    c.frame = (dt) => {
      const on = actors.along(c.line, car.x, car.z, c.s)
      c.s = on.s
      c.off = on.d > 40 ? c.off + dt : min(0, c.off + dt)
      if (c.off < 3) return
      c.off = -6
      actors.line({ x: car.x, z: car.z }, { x: to.x, z: to.z, name: to.name }).then((line) => { if (line) { c.line = line; c.s = 0; c.turns++ } })
    }
    return c
  }
  const join = (a, c, s) => { a.follow(c.line, { s, off: -1.7, pace: 0.4, corner: 0.95, passes: true }); a.way = c.line }
  // A car that keeps him company along it: gap metres in front of him, or behind. Robots and queues stop it as they stop
  // nobody else, and he may turn off, so one that is lost is behind him again when he looks. What it hits is not the end of it.
  function company(a, c, gap, top, back = 48) {
    if (!a || a.gone || a.mode !== 'line') return
    a.car.damage = min(a.car.damage, 0.3)
    const lost = a.way !== c.line, off = lost ? 999 : c.s + gap - a.driver.s
    cruise(a, lost ? 9 : clamp(car.speed + off / 3, 0, top))
    if (off < 120 || a.dist < 110 || car.speed < 6) return
    const to = c.s - back, p = to > 0 && onLine(c.line, to, -1.7)
    if (!p || (p.x - car.x) * sin(car.h) - (p.z - car.z) * cos(car.h) > -25) return
    for (let i = 0; i < h.traffic.n; i++) if (hypot(h.traffic.x[i] - p.x, h.traffic.z[i] - p.z) < 9) return
    join(a, c, to)
    Object.assign(a.car, { x: p.x, z: p.z, h: p.h, y: city.roadAlong(p.x, p.z, p.h, 12)?.y ?? h.ground(p.x, p.z), speed: car.speed, vx: sin(p.h) * car.speed, vz: -cos(p.h) * car.speed, w: 0 })
  }
  // Cars that belong to a job stay where they are when it is over, until he has driven off.
  function stays(a, dark = true) {
    if (!a || a.gone || left.some((x) => x.a === a)) return
    Object.assign(a, { mode: 'stand', colour: null, edge: false, rolls: 1, think: null, onHit: null, hazard: false })
    if (dark) a.siren = false
    left.push({ a, t: h.now })
  }

  // ---- on the card -------------------------------------------------------------------------------------------------
  // The beacon and the arrow on something that moves.
  function onto(c) {
    h.beacon.visible = far(c) > 30
    h.beacon.position.set(c.x, (Number.isFinite(c.y) ? c.y : h.ground(c.x, c.z)) + 60, c.z)
    point(h, c.x, c.z)
  }
  const clock = (job) => job.limit - job.time
  // Knocks since the last look, as the people in the seats count them (missionbeats.js).
  const knocked = (w, job) => { const n = job.talk?.knocks ?? 0, more = n - (w.knocks ?? 0); w.knocks = n; return max(0, more) }
  const worth = (job, pay) => { if (pay !== job.pay) { job.pay = pay; h.goalCard({ pay: h.money(pay) }) } }
  const note = (job, name, value) => (job.rows ??= []).push([name, value])
  // The way to a place, and whether he stands there.
  function stop(job, at, near = 18) { const go = lead(h, job, 12, at); return { ...go, here: go.d < near && car.speed < 1.2 } }
  const way = (go, what) => (go.d < 45 ? metres(go.d) + '  ·  ' + what : go.text)
  const hits = (r) => (r.down ? 'he is pulling over' : r.hits + (r.hits === 1 ? ' hit' : ' hits') + ' to stop him')

  // ---- the arrest -------------------------------------------------------------------------------------------------
  // He has stopped and gets out with his hands on his head. Stay beside him until somebody with handcuffs is there.
  function arrest(c, { need = 3, heavy = false, look = {} } = {}) {
    const a = { t: 0, gone: 0 }
    const man = send([beside(c, c.hw + 0.4, 0.3), beside(c, c.hw + 1.5, 0.1)], { figure: 'man', top: 0x3b2f2a, legs: 0x23262e, act: 7, ...look })
    summon(c, man ?? c, heavy)
    return {
      get share() { return min(1, a.t / need) },
      // 'held', 'gone', or null while it goes on.
      frame(dt) {
        const d = far(c)
        a.t = d < 11 && car.speed < 1.5 ? a.t + dt : max(0, a.t - dt / 2)
        a.gone = d > 60 ? a.gone + dt : 0
        return a.gone > 6 ? 'gone' : a.t >= need ? 'held' : null
      },
      text: () => (far(c) < 11 ? (car.speed < 1.5 ? 'Hold it there…' : 'Stop beside him') : metres(far(c)) + '  ·  go back to him'),
    }
  }
  const hit = (text) => h.say(text, 2.5, { level: 'alarm', key: 'hits' }) // the newest count, not one after the other
  const told = (n, speed) => hit(n > 0 ? (speed > 9 ? 'Hit. ' : 'Harder! ') + n + ' more' : 'He has had enough. Stay beside him')
  // Nowhere to go: he stands with the player's car against his, and gives up.
  function boxed(r, dt) {
    r.box = !r.down && r.car.speed < 1.2 && r.dist < 6.5 && car.speed < 2.5 ? (r.box ?? 0) + dt : 0
    if (r.box > 2.5) { r.stop(); h.sayNow('Boxed in. He gives up', 2.5) }
  }
  // Ram somebody to a standstill and hold him there: the middle of four of the jobs. over(): what comes after the arrest.
  function ram(w, job, { need, look, heavy = false, who, meta = null, left: time = null, over = null }, dt) {
    const r = w.run, c = r.car
    if (w.cuffs) {
      // Nobody is let go because the clock ran out while the handcuffs were going on.
      job.limit = max(job.limit, job.time + 20)
      if (w.held) return over(dt)
      const s = w.cuffs.frame(dt)
      if (s === 'gone') { h.end(false, 'You left him standing there'); return null }
      if (s === 'held') { w.held = true; if (over) return over(dt); h.end(true); return null }
      onto(c)
      if (far(c) < 14) h.$('route').hidden = true
      return { text: 'Hold him for the handcuffs', meta: w.cuffs.text(), left: null, progress: w.cuffs.share }
    }
    onto(c)
    if (!w.guard || w.guard.down) boxed(r, dt)
    if (r.down) job.limit = max(job.limit, job.time + 8)
    if (r.down && c.speed < 1.5) w.cuffs = arrest(c, { need, look, heavy })
    if (r.dist > 700) { h.end(false, 'He got away'); return null }
    return { text: 'Stop ' + who, meta: meta?.() ?? metres(r.dist) + '  ·  ' + hits(r), left: time ?? clock(job), progress: 1 - r.health / r.of }
  }
  // Somebody on his way to a door of his own, along the streets, until he is rammed.
  async function traveller(o, to) {
    const r = ahead(o.from ?? 105), line = r && await actors.line({ x: r.x, z: r.z }, { x: to.x, z: to.z, name: to.name })
    if (!line || line.len < 700) return null
    return { line, begun(w) {
      const p = onLine(line, 8, -1.7)
      w.run = runaway({ ...o, x: p.x, z: p.z, h: p.h, speed: 8 })
      w.run.actor.tune = { ...w.run.actor.tune, top: o.top }
      w.run.drive(line, { s: 8, pace: o.pace ?? 1 })
    } }
  }
  const remains = (w) => max(0, w.line.len - w.run.actor.driver.s)

  const JOBS = {
    // Four officers and a warrant. Now and then somebody leaves by the back as they go in at the front.
    async 'kss-ride'(W, def, network) {
      const to = den(network, 900, 3600), at = to && await doorstep(to)
      if (!at) return null
      const w = { phase: 'go', t: 0, out: 0, bolts: side.once('bolt') || rand() < W.bolt }
      return {
        front: to.front, d: to.d, stops: [[to.name, at.x, at.z]], limit: timeFor(to.d, def.pace), head: 'Door open',
        text: 'Four officers and a warrant for ' + to.label + '. Be there before the lookout has his phone out.',
        run(dt, job) {
          if (w.phase === 'go') {
            const go = stop(job, at)
            if (go.here) { w.phase = 'out'; h.sayNow('KSS! Everybody stay where you are!', 3); h.thump(2) }
            return { text: to.name, meta: way(go, 'stop at the door'), left: clock(job), progress: 0.75 * go.done }
          }
          if (w.phase === 'out') {
            // The clock was for the drive. They take the time they need.
            job.limit += dt
            w.t += dt
            if (w.out < W.officers && w.t > w.out * W.out) officer(car, w.out++, at.door)
            const all = W.officers * W.out + W.go
            if (w.t > all) {
              const r = w.bolts ? kerb(h, at.x + sin(at.h) * 34, at.z - cos(at.h) * 34, { out: -2.2, kinds: [3, 7], blocked: true, reach: 45 }) : null
              if (!r) { h.end(true); return null }
              w.phase = 'bolt'
              job.route = null
              w.run = runaway({ id: 'bolt', name: 'The one who ran', vehicle: pick([1, 9, 17]), x: r.x, z: r.z, h: cos(r.h - at.h) >= 0 ? r.h : r.h + PI, health: W.health, quick: 0.76, speed: 6 })
              job.limit = job.time + W.seconds
              h.sayNow('Somebody has left by the back! Ram him to a standstill', 4)
              h.playToneFX('hoot')
            }
            return { text: 'Officers going in', meta: w.out < W.officers ? w.out + ' of ' + W.officers + ' out  ·  keep the car still' : 'Wait for the all clear', left: null, progress: 0.75 + 0.25 * min(1, w.t / all) }
          }
          const r = w.run
          onto(r.car)
          boxed(r, dt)
          const got = r.down && r.car.speed < 1.5
          if (got || r.dist > 420 || clock(job) < dt * 2) {
            if (got) { worth(job, ten(job.pay * (1 + W.extra))); summon(r.car, r.car) }
            note(job, 'The one who ran', got ? 'Stopped, ' + pc(W.extra) : 'Got away')
            h.end(true)
            return null
          }
          return { text: 'Stop the one who ran', meta: metres(r.dist) + '  ·  ' + hits(r), left: clock(job), progress: 1 - r.health / r.of }
        },
      }
    },

    // A runner with a boot full of mushrooms: against the kerb, and stay there.
    'kss-stop'(W, def, network) {
      const r = ahead(90), w = {}
      if (!r) return null
      return {
        limit: def.limit, head: 'Arrested', text: 'A runner of ' + h.NET[network].name + ' is taking a boot of mushrooms out of a front. Ram him to a standstill, and stay beside him until the handcuffs are on.',
        begun() { w.run = runaway({ id: 'runner', name: 'The runner', vehicle: def.vehicle, build: { paint: floor(rand() * 8) }, ...r, health: 5, onRam: told }) },
        run: (dt, job) => ram(w, job, { who: 'the runner', need: W.hold, look: { figure: 'youth', top: 0x7a4a2a } }, dt),
      }
    },

    // Mr Naidoo saw the books. The network knows his face, and once he is in the car it knows the car.
    async 'kss-escort'(W, def) {
      const at = beyond(h, W.fetch[0], W.fetch[1], { out: 1.6, kinds: [4, 7] }), to = at && somewhere(1500 + 1300 * rand(), at, 'The court'), court = to && await doorstep(to)
      if (!court) return null
      const share = createShare(W), w = { phase: 'fetch', t: 0, man: null }, d = far(at), name = to.name
      return {
        d: to.d, stops: [[at.road, at.x, at.z], [name, court.x, court.z]], limit: timeFor(to.d + d, def.pace, 55), head: 'At the court',
        text: 'Mr Naidoo saw the books, and will say so in court. He is waiting in ' + at.road + '. The network knows his face, and soon it knows your car.',
        run(dt, job) {
          if (w.phase === 'fetch') {
            const go = stop(job, at, 11)
            if (!w.man && go.d < 75) w.man = send([{ x: at.x, z: at.z }], { ...WITNESS, act: 8 })
            if (go.here && !w.called) { w.called = true; if (w.man) walkers.redirect(w.man, [{ ...beside(car, -(car.hw + 0.5)), run: true }], true) }
            w.t = go.here ? w.t + dt : max(0, w.t - dt)
            if (w.t > W.aboard && (!w.man || w.man.gone || w.t > W.aboard + 3)) {
              if (w.man && !w.man.gone) walkers.redirect(w.man, [{ x: w.man.x, z: w.man.z }], true)
              w.phase = 'drive'
              w.t = 0
              job.step = 1
              h.routeToStop()
              h.say('Mr Naidoo is in. Every knock takes something off his nerve, and off your pay', 5)
            }
            return { text: 'Fetch Mr Naidoo in ' + at.road, meta: go.here ? 'He’s getting in…' : way(go, 'stop beside him'), left: clock(job), progress: 0.25 * go.done }
          }
          const go = stop(job, court)
          w.t += dt
          if (w.t > W.after && !job.hunt) hunt(job, def.hunt, 'Two cars have pulled out behind you. They know who’s in the back')
          for (let n = knocked(w, job); n > 0; n--) share.hit()
          worth(job, share.of(w.pay ??= job.pay))
          if (go.here || w.out > 0) {
            w.out = (w.out ?? 0) + dt
            job.limit += dt
            if (!w.off) { w.off = true; send([beside(car, -(car.hw + 0.5)), { ...court.door, run: true }], { ...WITNESS, leaves: true }); officer(car, 1, court.door) }
            if (w.out > W.out) { if (share.lost) note(job, 'His nerve', '−' + share.lost + '%'); h.end(true); return null }
            return { text: name, meta: 'He’s getting out…', left: null, progress: 1 }
          }
          return { text: name, meta: way(go, 'stop at the steps') + '  ·  nerve ' + pips((share.share - W.floor) / (1 - W.floor)), left: clock(job), progress: 0.25 + 0.75 * go.done }
        },
      }
    },

    // Somebody's car, found in a yard. He drives it home himself, Constable Vuyo follows in his, and the people who took it
    // want it back.
    async 'kss-recover'(W, def) {
      const at = beyond(h, W.fetch[0], W.fetch[1], { out: -1.4, kinds: [4, 7] }), to = at && (mapped('police', 'The KSS pound', 1000, 3400, at) ?? somewhere(1400 + 1200 * rand(), at, 'The KSS pound')), gate = to && await doorstep(to)
      if (!gate) return null
      const share = createShare(W), d = far(at), vehicle = pick(W.cars.filter((v) => v !== h.build.vehicle)), name = h.FLEET[vehicle].name
      const build = { ...h.stock, vehicle, paint: floor(rand() * 8), rims: 1, tyres: 1, plates: false }, w = { phase: 'fetch', t: 0, found: null, own: null, way: null }
      return {
        d: to.d, stops: [[at.road, at.x, at.z], [to.name, gate.x, gate.z]], limit: timeFor(to.d + d, def.pace, 60), head: 'Signed for',
        text: cap(a(name)) + ' that was taken has turned up in ' + at.road + ', plates already off. Drive it to the pound yourself, before the crew that took it comes back.',
        begun() { w.found = add({ id: 'found', name: 'The found car', vehicle, build, x: at.x, z: at.z, y: at.y, h: at.h, colour: BLUE }) },
        run(dt, job) {
          if (w.phase === 'fetch') {
            const go = stop(job, w.found.car, 9)
            w.t = go.here ? w.t + dt : max(0, w.t - dt)
            if (w.t > W.swap) {
              const f = w.found.car, spot = { x: f.x, z: f.z, y: f.y, h: f.h }, mine = { ...h.build }, here = { x: car.x, z: car.z, y: car.y, h: car.h }
              w.found.remove()
              h.lend(build)
              Object.assign(car, spot, { vx: 0, vz: 0, w: 0, speed: 0 })
              w.own = add({ id: 'own', name: 'Constable Vuyo, in yours', vehicle: mine.vehicle, build: mine, ...here, colour: '#ffffff' })
              const there = { x: gate.x, z: gate.z, name: to.name }
              actors.line(here, there).then((line) => { if (line && !w.own.gone) join(w.own, w.way = course(line, there), 0) })
              w.phase = 'drive'
              w.t = 0
              job.step = 1
              h.routeToStop()
              h.thump(1)
              h.say('The ' + name + ' is yours as far as the pound. Constable Vuyo has the keys of your own car, and stays behind you', 5)
            }
            return { text: 'The ' + name + ' in ' + at.road, meta: go.here ? 'Changing cars…' : way(go, 'stop beside it'), left: clock(job), progress: 0.25 * go.done }
          }
          const go = stop(job, gate)
          w.t += dt
          if (w.way) { w.way.frame(dt); company(w.own, w.way, -18, 32); if (go.d < 60) park(w.own, () => beside(car, 0, -9)) }
          if (w.t > W.after && !job.hunt) hunt(job, def.hunt, 'That is their car, they think, and they want it back')
          for (let n = knocked(w, job); n > 0; n--) share.hit()
          worth(job, share.of(w.pay ??= job.pay))
          if (go.here) { if (share.lost) note(job, 'The paint', '−' + share.lost + '%'); h.end(true); return null }
          return { text: to.name, meta: way(go, 'stop at the gate') + '  ·  paint ' + pips((share.share - W.floor) / (1 - W.floor)), left: clock(job), progress: 0.25 + 0.75 * go.done }
        },
        // He gets his own back where Vuyo has it, or beside this one, and the found car stays at the gate.
        over() {
          if (!h.borrowed) return
          const here = { x: car.x, z: car.z, y: car.y, h: car.h }, v = w.own && !w.own.gone && far(w.own.car) < 70 ? w.own.car : null
          const back = v ? { x: v.x, z: v.z, y: v.y, h: v.h } : behind(car, 8) ?? { ...beside(car, 2.8), y: car.y, h: car.h }
          w.own?.remove()
          h.lend(null)
          Object.assign(car, back, { vx: 0, vz: 0, w: 0, speed: 0 })
          stays(add({ id: 'found', vehicle, build, ...here }))
        },
      }
    },

    // A bakkie full of stripped cable on its way to a yard. The friend on the back throws it at whoever comes close.
    async 'kss-runner'(W, def) {
      const yard = den('copper', W.yard[0], W.yard[1], ['scrap yard'])
      const go = yard && await traveller({ id: 'runner', name: 'The bakkie', vehicle: def.vehicle, build: { paint: 1 }, health: def.health, top: 25, onRam: told }, yard)
      if (!go) return null
      const w = { line: go.line, wait: W.every }
      return {
        front: yard.front, limit: 600, head: 'Lights back on', text: 'A bakkie full of stripped cable is on its way to ' + yard.label + '. Stop it before it gets there, and mind the back of it.',
        begun() { go.begun(w); props.rolls.load(w.run.car, 6); scene = w.run.car },
        run(dt, job) {
          const c = w.run.car
          if (!w.run.down) {
            const to = remains(w)
            if (w.run.actor.arrived || to < 22) { h.end(false, 'He is through the gate of the yard'); return null }
            // The clock is how long he still needs.
            job.limit = job.time + to / 17
            const on = (c.x - car.x) * sin(c.h) - (c.z - car.z) * cos(c.h), off = abs((car.x - c.x) * cos(c.h) + (car.z - c.z) * sin(c.h))
            w.wait -= dt
            if (w.wait < 0 && on > W.near && on < W.far && off < 7 && c.speed > 6) {
              w.wait = W.every * (0.7 + 0.6 * rand())
              props.rolls.throw(c)
              if (!w.warned) { w.warned = true; h.sayNow('He is throwing the cable off the back!', 3) }
            }
          }
          return ram(w, job, { who: 'the bakkie', need: W.hold, look: { figure: 'worker', top: 0x55606a }, meta: () => metres(w.run.dist) + '  ·  ' + hits(w.run) + '  ·  yard in ' + metres(remains(w)) }, dt)
        },
      }
    },

    // Two units on ice. The light is on all the way, the KSS holds the robots, and the box must not be shaken.
    async 'kss-blood'(W, def) {
      const to = mapped('hospital', 'The hospital', 1500, 4200) ?? somewhere(2600, car, 'The clinic'), at = to && await doorstep(to)
      if (!at) return null
      const share = createShare(W), w = { t: 0, look: 0 }
      return {
        d: to.d, stops: [[to.name, at.x, at.z]], limit: timeFor(to.d, def.pace, 22), head: 'In time',
        text: 'Two units of blood on ice for ' + to.name.replace(/^The/, 'the') + '. The light is on and the KSS holds the robots for you. Do not shake the box.',
        begun: () => light.hold(true),
        run(dt, job) {
          const go = stop(job, at, 16)
          if ((w.look -= dt) < 0) { w.look = 0.3; green() }
          for (let n = knocked(w, job); n > 0; n--) { share.hit(); h.say('Careful with the box  ·  −' + round(W.knock * 100) + '%', 2, { key: 'box' }) }
          worth(job, share.of(w.pay ??= job.pay))
          w.t = go.here ? w.t + dt : 0
          if (go.here && !w.nurse) { w.nurse = true; w.early = clock(job) >= W.early; send([at.door, { ...beside(car, -(car.hw + 0.7)), run: true }, { ...at.door, run: true }], { figure: 'woman', top: 0xf2f6f7, legs: 0x3f8f8a, leaves: true }) }
          if (w.t > W.hold) {
            if (share.lost) note(job, 'The box', '−' + share.lost + '%')
            if (w.early) { worth(job, ten(job.pay * (1 + W.bonus))); note(job, 'With time to spare', pc(W.bonus)) }
            h.end(true)
            return null
          }
          return { text: to.name, meta: go.here ? 'She’s taking the box…' : way(go, 'stop at the door') + '  ·  box ' + pips((share.share - W.floor) / (1 - W.floor)), left: clock(job), progress: go.done }
        },
      }
    },

    // Three cars to a counting room at first light, without a sound: who hears them empties the room.
    async 'kss-raid'(W, def, network) {
      const to = den(network, 1400, 3400), step = to && await doorstep(to), line = step && await actors.line({ x: car.x, z: car.z }, { x: step.x, z: step.z, name: to.name })
      if (!line) return null
      const end = onLine(line, line.len - 2), at = await doorstep(to, end.h) ?? step, facing = cos(at.h - end.h) >= 0 ? at.h : at.h + PI
      const noise = createNoise(), trip = course(line, { x: step.x, z: step.z, name: to.name }), w = { phase: 'go', t: 0, out: 0, people: [], turns: 0 }
      // Boys with phones on the corners, left and right in turn: how far down the line, and on which side.
      const corners = [0.32, 0.52, 0.7, 0.86].map((k, i) => ({ s: line.len * k, side: i % 2 ? -1 : 1 }))
      // Where the two others stop: room for him between them, whether they are there first or he is.
      const place = (ahead) => () => (w.phase === 'in' ? beside(car, 0, ahead) : { x: at.x + sin(facing) * ahead, z: at.z - cos(facing) * ahead })
      const sirens = () => { light.hold(true); for (const a of [w.lead, w.tail]) if (a) a.siren = true }
      return {
        front: to.front, d: to.d, stops: [[to.name, at.x, at.z]], limit: timeFor(to.d, def.pace, 45), head: 'Room full',
        text: 'Three cars to ' + to.label + '. No sirens and no racing: the lookouts are on the corners, and if they hear you the room is empty.',
        begun() {
          if (h.hour < W.from || h.hour > W.to) { h.passTime((W.hour - h.hour + 24) % 24); h.say('Five in the morning. The street is still asleep', 4) }
          const p = onLine(line, 24, -1.7), back = behind(car, 15) ?? { x: car.x - sin(car.h) * 15, z: car.z + cos(car.h) * 15, h: car.h }
          w.lead = kss({ id: 'lead', name: 'Sergeant Nkosi', x: p.x, z: p.z, h: p.h })
          join(w.lead, trip, 24)
          w.tail = kss({ id: 'tail', name: 'Constable Vuyo', ...back })
          join(w.tail, trip, 0)
        },
        run(dt, job) {
          const go = stop(job, at)
          trip.frame(dt)
          // The first car sets a pace nobody wakes up from, and waits for him; the last one keeps his distance.
          company(w.lead, trip, noise.heard ? 40 : 30, noise.heard ? 27 : 18)
          company(w.tail, trip, -16, noise.heard ? 30 : 23, 62)
          // Down streets of his own there are boys with phones as well.
          if (w.turns !== trip.turns) { w.turns = trip.turns; corners.splice(0, 9, ...[0.5, 0.82].map((k, i) => ({ s: trip.line.len * k, side: i ? -1 : 1 })).filter((c) => c.s > 150)) }
          if (go.d < 90 || w.phase === 'in') { park(w.lead, place(10)); park(w.tail, place(-BEHIND)) }
          if (w.phase === 'in') {
            job.limit += dt
            w.t += dt
            const from = [car, ...[w.lead, w.tail].filter((a) => far(a.car) < 60).map((a) => a.car)]
            if (w.out < W.officers && w.t > w.out * W.out) { officer(from[w.out % from.length], floor(w.out / from.length), at.door); w.out++ }
            if (w.t > W.officers * W.out + 2) {
              const extra = (noise.heard ? 0 : W.silence) + (w.first ? W.first : 0)
              worth(job, ten(job.pay * (1 + extra)))
              note(job, 'Not a sound', noise.heard ? 'They heard you' : pc(W.silence))
              if (w.first) note(job, 'First at the door', pc(W.first))
              h.end(true)
              return null
            }
            return { text: 'KSS! Hands where we can see them!', meta: min(w.out, W.officers) + ' of ' + W.officers + ' in', left: null, progress: 1 }
          }
          let near = false
          for (const p of w.people) if (far(p.at) < W.lookout) near = true
          if (corners.length && corners[0].s - trip.s < 260) {
            const c = corners.shift(), p = onLine(trip.line, c.s), spot = kerb(h, p.x, p.z, { out: 1.7, side: c.side, kinds: [2, 7], blocked: true, reach: 30, length: 10 })
            if (spot) w.people.push({ at: spot, man: send([{ x: spot.x, z: spot.z }], { figure: 'youth', top: 0x2d2f38, legs: 0x1c1d23, act: 3 }) })
          }
          if (!noise.heard) {
            const loud = noise.frame(dt, { speed: car.speed, boosting: !!car.fire, knocks: knocked(w, job), hooting: light.on, lookout: near })
            if (loud) {
              sirens()
              for (const p of w.people) if (p.man && !p.man.gone) p.man.act = 1
              job.limit = job.time + min(clock(job), W.clock)
              h.sayNow('They have heard you! Sirens on: ' + W.clock + ' seconds before the room is empty', 5)
            }
          }
          if (go.here) { w.phase = 'in'; w.t = 0; w.first = far(w.lead.car, at) > 30; sirens(); h.thump(3) }
          return { text: to.name, meta: way(go, 'stop at the door') + (noise.heard ? '  ·  they know' : '  ·  ' + (near ? 'lookout!  ' : 'noise ') + pips(noise.level)), left: clock(job), progress: go.done }
        },
        marks: () => (noise.heard ? [] : w.people.map((p) => ({ x: p.at.x, z: p.at.z, colour: '#ff5a4a', r: 5.5, edge: false, map: false }))),
      }
    },

    // A yard with one way out. The roller door is coming down: be the lid on the pot.
    async 'kss-chop'(W, def) {
      const to = den('ghost', 1200, 3600, ['chop shop', 'spray booth', 'plate workshop']), yard = to && await yardBy(to)
      if (!yard) return null
      const w = { phase: 'go', t: 0, open: 1, out: 0, cars: [], got: 0, sent: 0 }
      const next = () => runaway({ id: 'bolt', name: 'Out of the yard', vehicle: pick([1, 9, 17, 10]), x: yard.deep.x, z: yard.deep.z, h: yard.out, health: W.health, quick: 0.78 })
      return {
        front: to.front, d: to.d, stops: [[to.name, yard.x, yard.z]], limit: timeFor(to.d, def.pace, 40), head: 'Lid on the pot',
        text: 'Ghost Plates strip cars at ' + to.label + '. The yard has one roller door, and it comes down when they see you. Stop across it, and stay there.',
        begun() { props.door.put(yard.wall.x, yard.wall.z, yard.out + PI); walls(yard); scene = yard },
        run(dt, job) {
          const go = stop(job, yard, 7)
          if (w.phase === 'go') {
            if (!w.seen && go.far < W.alarm) { w.seen = true; h.sayNow('They have seen you. The door is coming down!', 4); h.playToneFX('hoot') }
            if (w.seen) { w.open = max(0, w.open - dt / W.door); props.door.set(w.open) }
            if (w.open <= 0) { h.end(false, 'The door was down before you were there'); return null }
            if (go.here) { w.phase = 'lid'; w.t = 0; h.sayNow('Stay across it. Whatever comes', 4) }
            return { text: to.name, meta: way(go, 'stop across the door') + (w.seen ? '  ·  door ' + pips(w.open) : ''), left: w.seen ? w.open * W.door : clock(job), progress: 0.7 * go.done }
          }
          job.limit = job.time + 60
          w.t += dt
          if (w.out < W.officers && w.t > 0.8 + w.out * W.out) officer(car, w.out++, yard.side, { leaves: true })
          // They come at the door one after the other. A car that stands in front of him has lost; one that is out has not.
          if (w.sent < W.cars && w.t > 3 + w.sent * 6.5) { w.sent++; const r = next(); w.cars.push({ r, t: 0, state: 'in', brain: r.actor.think }); r.actor.think = (d, a) => out(a, yard) }
          for (const o of w.cars) {
            const c = o.r.car, past = (c.x - yard.x) * sin(yard.out) - (c.z - yard.z) * cos(yard.out)
            if (o.state === 'in') {
              o.t = c.speed < 1 ? o.t + dt : 0
              if (past > 9) { o.state = 'free'; o.t = 0; o.r.actor.think = o.brain; h.sayNow('One is out! Ram him, or let him go and hold the door', 4) }
              else if (o.t > 2.2 || o.r.down) { o.state = 'got'; o.r.stop(); w.got++; stays(o.r.actor); h.say('He has switched it off  ·  ' + pc(W.extra), 3) }
            } else if (o.state === 'free') {
              o.t += dt
              boxed(o.r, dt)
              if (o.r.down && c.speed < 1.5) { o.state = 'got'; w.got++; summon(c, c) } else if (o.t > W.seconds || o.r.dist > 420) { o.state = 'lost'; o.r.remove() }
            }
          }
          const loose = w.cars.find((o) => o.state === 'free'), busy = w.sent < W.cars || w.cars.some((o) => o.state === 'in' || o.state === 'free')
          if (!busy && w.t > 9) {
            worth(job, ten(job.pay * (1 + W.extra * w.got)))
            note(job, 'Cars that stayed', w.got + ' of ' + W.cars + (w.got ? ', ' + pc(W.extra * w.got) : ''))
            h.end(true)
            return null
          }
          if (loose) { onto(loose.r.car); return { text: 'Stop the one that got out', meta: metres(loose.r.dist) + '  ·  ' + hits(loose.r), left: W.seconds - loose.t, progress: 1 - loose.r.health / loose.r.of } }
          return { text: 'You’re the lid on the pot', meta: go.d < 8 ? 'Stay across the door  ·  ' + w.got + ' of ' + W.cars + ' gave up' : metres(go.d) + '  ·  back across the door!', left: null, progress: 0.7 + 0.3 * min(1, w.t / 16) }
        },
      }
    },

    // A white taxi without plates, with money in it. He does not know who is behind him; the street decides where it ends.
    async 'kss-ledger'(W, def) {
      const to = den('ledger', 2000, 3400, ['counting room', 'safe house'])
      const go = to && await traveller({ id: 'money', name: 'The white taxi', vehicle: def.vehicle, build: { paint: 7, plates: false }, health: def.health, top: 13, onRam: struck }, to)
      if (!go) return null
      const w = { line: go.line, near: 0, look: 0, busy: false, spooked: false }, share = createShare({ knock: W.busy, floor: W.floor })
      function struck(n, speed) {
        if (w.busy && n > 0) { share.hit(); h.sayNow('Not here! There are people everywhere  ·  −' + round(W.busy * 100) + '%', 3) } else told(n, speed)
        flee('He knows now')
      }
      function flee(why) {
        if (w.spooked) return
        w.spooked = true
        w.run.actor.tune = { ...w.run.actor.tune, top: h.spec_.top * 0.74 }
        w.run.actor.driver.tune = w.run.actor.tune
        if (why) h.say(why + '. He is running for the counting room', 3)
      }
      return {
        front: to.front, limit: 600, head: 'Every note of it', text: 'The Ledger is moving a bag of cash to ' + to.label + ' in a white taxi with no plates. Stay back until the street is quiet, and stop it there.',
        begun: () => go.begun(w),
        run(dt, job) {
          const c = w.run.car
          if (!w.run.down) {
            const to = remains(w)
            if (w.run.actor.arrived || to < 22) { h.end(false, 'He is home, and the bag with him'); return null }
            job.limit = job.time + to / (w.spooked ? 17 : 11)
            if ((w.look -= dt) < 0) { w.look = 0.5; w.busy = busyAt(c) }
            w.near = !w.spooked && w.run.dist < W.spook ? w.near + dt : max(0, w.near - dt / 2)
            if (w.near > W.spooked) flee('You were in his mirror too long')
          }
          worth(job, share.of(w.pay ??= job.pay))
          return ram(w, job, {
            who: 'the white taxi', need: W.hold, heavy: true, look: { figure: 'elder', top: 0xdadde2, legs: 0x20242c },
            meta: () => metres(w.run.dist) + '  ·  ' + (w.busy ? 'too many people here' : 'quiet here: now') + '  ·  ' + (w.spooked ? hits(w.run) : w.near > 1 ? 'he is looking in his mirror' : 'he has not seen you'),
            over: () => bag(job, w, W, share),
          }, dt)
        },
      }
    },

    // The boss himself, in something heavy, with a chase car between him and everybody else.
    'kss-boss'(W, def, network) {
      const r = ahead(120), b = ahead(98), net = h.NET[network], w = { t: 0 }
      if (!r || !b) return null
      return {
        limit: def.limit, head: 'On the wall', text: cap(net.boss) + ' of ' + net.name + ' is in the black Indlovu, with a chase car behind him. Take the chase car first. Tactical is two minutes out.',
        begun() {
          w.run = runaway({ id: 'boss', name: cap(net.boss), ...dark(W.car, '#15171b'), ...r, health: def.health, quick: 0.8, onRam: told, share: () => (w.guard.down || w.guard.actor.gone ? 1 : W.shield) })
          w.guard = runaway({ id: 'guard', name: 'The chase car', ...dark(4, '#2b2f36'), ...b, colour: '#ffb347', health: W.guard, quick: 1.02, onRam: (n) => hit(n > 0 ? 'The chase car: ' + n + ' more' : 'The chase car is finished. Now him') })
          const stuck = createUnstick(rand)
          w.guard.actor.think = (dt, a) => { shield(a, w.run, w.guard); if (!w.guard.down) stuck(dt, a.car, a.input) }
        },
        run(dt, job) {
          w.t += dt
          if (w.t > W.tactical && !w.heavy && !w.run.down) {
            w.heavy = true
            w.run.actor.tune = { ...w.run.actor.tune, top: w.run.actor.tune.top * W.slow }
            chaser(w.run.car, { heavy: true, from: 120, room: 13, top: 27 })
            h.sayNow('Tactical is behind him. He has nowhere to go fast', 4)
          }
          if (w.guard.down && !w.guard.done) { w.guard.done = true; stays(w.guard.actor) }
          return ram(w, job, {
            who: net.boss, need: W.hold, heavy: !w.heavy, look: { figure: 'heavy', top: 0x15161a, legs: 0x15161a },
            meta: () => metres(w.run.dist) + '  ·  ' + (w.guard.down ? hits(w.run) : 'chase car: ' + w.guard.hits + ' more') + (w.heavy ? '' : '  ·  Tactical in ' + ceil(max(0, W.tactical - w.t)) + ' s'),
          }, dt)
        },
      }
    },
  }

  // ---- the parts of single jobs ----------------------------------------------------------------------------------------
  function hunt(job, level, why) {
    job.hunt = level
    h.hunters.jammed = h.hunters.blind = 0
    h.hunters.raise(level)
    h.sayNow(why, 4)
  }
  // The KSS holds the robots in front of him: green along his way until he is through.
  function green(reach = 170) {
    const until = h.traffic.time + 2.5, fx = sin(car.h), fz = -cos(car.h)
    release(h.traffic.time)
    for (const n of h.nodes.values()) {
      if (!n.signal || abs(n.x - car.x) > reach || abs(n.z - car.z) > reach) continue
      const on = (n.x - car.x) * fx + (n.z - car.z) * fz, off = (n.x - car.x) * fz - (n.z - car.z) * fx
      if (on > -12 && on < reach && abs(off) < 30) hold(n, car.h, until)
    }
  }
  function busyAt(c) {
    let cars = 0, people = 0
    for (let i = 0; i < h.traffic.n; i++) if (hypot(h.traffic.x[i] - c.x, h.traffic.z[i] - c.z) < 38) cars++
    for (const p of walkers.people) if (hypot(p.x - c.x, p.z - c.z) < 26) people++
    return tooBusy({ kind: city.nearestRoad(c.x, c.z, 20)?.e.kind ?? 7, cars, people })
  }
  // The bag on the back seat: hand it in, or some of it.
  function bag(job, w, W, share) {
    if (!w.asked) {
      w.asked = true
      const all = () => { w.answer = 'in' }
      h.prompts.ask({ id: 'kss-bag', who: 'The bag on the back seat', text: 'It is open, and nobody has counted it yet. Tactical is still at the corner.', seconds: 11, urgent: true, colour: '#ffb62e', pass: all, options: [
        { label: 'Hand it in', note: 'the job’s pay', side: 'duty', fn: all },
        { label: 'Take some first', note: h.money(W.bag) + ', suspicion +15', side: 'chaos', fn: () => { w.answer = 'some' } },
      ] })
    }
    if (!w.answer) return { text: 'The bag', meta: 'Tactical is coming round the corner', left: null, progress: 1 }
    if (share.lost) note(job, 'Among people', '−' + share.lost + '%')
    if (w.answer === 'some') { note(job, 'Out of the bag', '+' + h.money(W.bag)); h.pay(W.bag, 'Out of the bag', 'crews'); heard('bag') }
    h.end(true)
    return null
  }
  // Between the boss and whoever comes, and into him when he is close.
  function shield(a, boss, own) {
    const c = a.car, i = a.input, b = boss.car, d = hypot(b.x - car.x, b.z - car.z) || 1
    if (own.down) { i.gas = 0; i.brake = c.speed > 1 ? 1 : 0; i.hand = c.speed <= 1; return }
    const close = a.dist < 26, x = close ? car.x + car.vx * 0.35 : b.x + ((car.x - b.x) / d) * 10, z = close ? car.z + car.vz * 0.35 : b.z + ((car.z - b.z) / d) * 10
    const err = wrap(atan2(x - c.x, -(z - c.z)) - c.h)
    i.dir = clamp(err * 2.2, -1, 1)
    i.brake = abs(err) > 0.8 && c.speed > 13 ? 0.7 : 0
    i.gas = i.brake ? 0 : abs(err) > 1.2 ? 0.45 : 1
    i.hand = false
  }
  // Out through the door, whatever stands in it.
  function out(a, yard) {
    const c = a.car, i = a.input, x = yard.x + sin(yard.out) * 14, z = yard.z - cos(yard.out) * 14, err = wrap(atan2(x - c.x, -(z - c.z)) - c.h)
    i.dir = clamp(err * 2, -1, 1)
    i.gas = c.speed < 9 ? 0.8 : 0
    i.brake = 0
    i.hand = false
  }
  // Ground behind the pavement, near a front, that is deep and wide enough for a yard. Where to stop is x, z.
  async function yardBy(to) {
    const there = await survey(to, 330, true), { city } = there
    for (let k = 0; k < 90; k++) {
      const a = rand() * 2 * PI, d = 30 + 270 * sqrt(rand()), at = kerb(there, to.x + sin(a) * d, to.z - cos(a) * d, { out: -1.3, kinds: [4, 7], reach: 60, length: 30 })
      if (!at) continue
      const back = (m, side = 0) => ({ x: at.x - cos(at.h) * m + sin(at.h) * side, z: at.z - sin(at.h) * m - cos(at.h) * side })
      let clear = true
      for (let m = 4; m <= 17 && clear; m += 3) for (const s of [-5.5, -2.5, 0, 2.5, 5.5]) { const p = back(m, s); if (city.inBuilding(p.x, p.z) || !(city.offRoad(p.x, p.z) > 0.5)) { clear = false; break } }
      if (clear) return { x: at.x, z: at.z, h: at.h, out: at.h + PI / 2, wall: back(4.7), deep: back(15), side: back(9, 2.2) }
    }
    return null
  }
  // What the wall is made of, for whoever drives into it: it is drawn by kssprops.js.
  function walls(yard) {
    return [-4.5, 4.5].map((side) => {
      const x = yard.wall.x + cos(yard.out) * side, z = yard.wall.z + sin(yard.out) * side
      const a = add({ id: 'wall', vehicle: 1, x, z, h: yard.out, mode: 'held', mass: 80, tough: 60, look: props.nothing })
      Object.assign(a.car, { hw: 1.7, hl: 0.25 })
      a.fixed = { x, z, h: yard.out }
      return a
    })
  }

  // Cable he has driven over.
  function under() {
    const W = WORK['kss-runner']
    car.vx *= W.slow
    car.vz *= W.slow
    car.damage = min(0.97, car.damage + W.harm)
    h.bump(4)
    h.say('Cable under the wheels', 2, { key: 'cable' })
  }
  // The yard and the cable are gone once he has driven off, or when the next job needs the place.
  function clear() {
    scene = null
    props.away()
    for (const a of actors.list.slice()) if (a.fixed) a.remove()
  }

  async function startWarning(network = 'ghost') {
    const netId = network === 'ledger' ? 'ledger' : 'ghost'
    const to = den(netId, 900, 3200), at = to && await doorstep(to)
    if (!at || h.job) { if (!at) h.say('No open front to warn near here', 4); return false }
    if (!await open([[to.name, at.x, at.z]])) { h.say('No clear route to that front', 4); return false }
    clear()
    const limit = max(45, (to.d * 1.15) / 18)
    const pay = round(((side.tipPay?.() ?? 5000) * 1.35) / 10) * 10
    work = { id: 'kss-warn', plan: { front: null, over() {} }, against: netId }
    h.begin(
      { id: 'kss-warn', name: 'Rush warning · ' + (h.NET[netId]?.name ?? netId), kind: 'run', police: false, warn: netId, pace: 18, from: 'crews', head: 'Front warned' },
      {
        stops: [[to.name, at.x, at.z]], limit, pay,
        text: 'Beat Sergeant Nkosi’s raid team to ' + to.label + ' and warn them to clear the room.',
        run(dt, job) {
          const go = stop(job, at, 16)
          if (go.here) {
            const r = side.tip?.(h.played, { network: netId, rush: true })
            const netObj = nets.list.find((n) => n.id === netId)
            if (netObj) netObj.standing = min(100, (netObj.standing ?? 0) + (r?.standingGain ?? 12))
            if (r?.event === 'sting') heard('seen')
            h.say('Front warned ahead of Nkosi  ·  standing +12', 5, { level: 'story' })
            h.end(true)
            return null
          }
          return { text: 'Warn ' + to.name, meta: way(go, 'flash lights at the door'), left: clock(job), progress: go.done }
        },
      },
    )
    h.say('Race ahead of Nkosi to warn ' + to.label + ' before the raid hits!', 6)
    return true
  }

  return {
    get busy() { return !!work },
    get work() { return work },
    startWarning,
    async start(id) {
      const def = DUTY[id], make = JOBS[id]
      if (!def || !make) return false
      // A place that no street goes to is no place: he is sent to another.
      const against = target(def.against, nets.list, nets.turfAt(car.x, car.z), id === 'kss-boss' ? away : undefined), more = extra(id)
      if (def.against && !against) return false
      let plan = null
      tried.clear()
      for (let k = 0; k < 4 && !plan && !h.job; k++) {
        plan = await make(WORK[id], def, against)
        if (plan?.stops && !await open(plan.stops)) plan = null
      }
      if (!plan || h.job) { if (!plan) h.say('There is no place for that near here. Try a busier part of town', 4); return false }
      clear()
      work = { id, plan, against }
      h.begin({ id, name: def.name, kind: def.kind, police: true, pace: def.pace ?? 14, from: 'duty', contact: TEAM[id], head: plan.head, against },
        { ...(plan.stops && { stops: plan.stops }), limit: plan.limit, pay: payFor(def, (plan.d ?? 0) / 1000, side.rate() * (1 + more)), more, text: plan.text, run: plan.run })
      plan.begun?.()
      h.say(plan.text, 7)
      return true
    },
    frame(dt) {
      for (let i = left.length - 1; i >= 0; i--) {
        const { a, t } = left[i], waited = h.now - t
        if (a.gone || a.dist > 170 || waited > 180) { a.remove(); left.splice(i, 1) } else if (waited > 25) a.siren = false
      }
      props.rolls.frame(dt, under)
      custody(dt)
      if (!scene) return
      for (const a of actors.list) if (a.fixed) Object.assign(a.car, a.fixed, { vx: 0, vz: 0, w: 0, speed: 0 })
      if (!work && far(scene) > 190) clear()
    },
    // The front they went through is shut for a while, and a stopped car stays where it is.
    ended(won) {
      const w = work
      if (!w) return
      w.plan.over?.()
      work = null
      for (const a of actors.list.slice()) {
        if (!/^kss-/.test(a.id) || a.fixed || left.some((x) => x.a === a)) continue
        // Whoever is on the way to an arrest still gets there.
        if (/help/.test(a.id)) left.push({ a, t: h.now })
        else if (a.dist > 90) a.remove()
        else stays(a)
      }
      release()
      light.hold(false)
      h.prompts.close('kss-bag')
      if (won && w.plan.front) nets.raid(w.plan.front)
    },
    marks: () => work?.plan.marks?.() ?? [],
    dispose() {
      shut = true
      work = null
      left.length = 0
      release()
    },
  }
}
