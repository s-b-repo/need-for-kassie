// The people of the taxi trade on the pavement (walkers.js draws and moves them): the marshal and the head of the queue
// at the rank near the car, whoever walks to the sliding door, whoever gets out, and a hand held up at the kerb.
// taxiwork.js counts seats and money; when the pavement is full or the machine is weak it goes on without them.
//
//   const people = createTaxiPeople(h)
//   people.open(kerb)  .close()              the rank near the car; kerb from taxiway.js kerbAt
//   people.frame(dt, { queue, type })        queue: how many stand there; type(): who the next one is
//   people.first(seats)                      the first in the queue who fits: { p, type }, out of the queue
//   people.fetch(one, { run, done, lost })   he walks to the door; done(type) as he gets in, lost(type) if he does not
//   people.due(seatsOf)                      the seats they will take, those who are walking to it
//   people.hold(on)                          the taxi moves: everybody on the way to it waits
//   people.off(types)                        these get out, one after the other, and walk away
//   people.raise({ x, z, h, type })          somebody with a hand up: { p, type }      people.drop(hand)  and down again
//   people.clear()                           all of them are gone (the car is somewhere else)
import { pavement as spot } from './taxiway.js'

const { abs, hypot, sin, cos, min, max, floor, sqrt } = Math
const LOOKS = {
  gogo: { figure: ['gogo'] },
  late: { figure: ['man', 'lady', 'worker', 'woman'], top: [0x1d1f26, 0xe8e6e0, 0x2f4a7a], legs: [0x1a1c20] },
  student: { figure: ['hoodie', 'locs', 'braids', 'scrawny'], top: [0xd9b23a, 0x3a6b4a, 0xc96a2a, 0x4f8fb8] },
  choir: { figure: ['lady', 'woman', 'gogo', 'heavy'], top: [0xf5f1e8], legs: [0x1c3f8f] },
  trader: { figure: ['strong', 'woman', 'heavy'], top: [0xc96a2a, 0x3a6b4a] },
  uncle: { figure: ['elder'], top: [0x6b4a2a] },
}
const ANY = ['man', 'worker', 'woman', 'lady', 'braids', 'locs', 'curvy', 'strong', 'heavy', 'scrawny', 'thick', 'hoodie', 'elder']
const NO = () => false
const DOOR = 0.55 // metres ahead of the middle of the taxi
export const VEST = 0xff7a1a // the marshal's

export function createTaxiPeople(h) {
  const { car, city, walkers, random } = h
  const HEAD = h.low ? 4 : 8 // how many of a queue are shown
  const pick = (list) => list[floor(random() * list.length) % list.length]
  const street = (x, z) => city.nearestRoad(x, z, 60, (e) => !e.dead)?.e ?? null
  let post = null, moving = false
  const coming = [], leaving = [], going = [], hands = []

  function make(type, x, z, face) {
    const e = street(x, z), look = LOOKS[type] ?? {}
    if (!e) return null
    // The second point is never reached: they stand until somebody sends them on.
    const p = walkers.send(e, [{ x, z }, { x, z, go: NO }], { figure: pick(look.figure ?? ANY), top: look.top && pick(look.top), legs: look.legs && pick(look.legs) })
    if (p) { p.h = p.face = face; p.pace = 1.25 + 0.35 * random() }
    return p
  }
  // On along these points, and there they stand, facing that way.
  function lead(p, points, face = null, run = false) {
    const last = points.at(-1)
    p.path = [{ x: p.x, z: p.z }, ...points.map((q) => ({ x: q.x, z: q.z, run })), { x: last.x, z: last.z, go: NO }]
    p.leg = 1
    p.act = 0
    if (face !== null) p.face = face
  }
  const well = (p) => p && !p.gone && p.state === 'up'

  const slot = (i) => {
    // Not into a shop front: closer to the road where the pavement is narrow.
    const a = spot(post.kerb, 0.6 - i * 0.95, 2.3)
    return city.inBuilding(a.x, a.z) ? spot(post.kerb, 0.6 - i * 0.95, 1.1) : a
  }

  // Where one gets in: the sliding door on the pavement side. Whoever stands on the other side goes round the bumper.
  function doorWay(p) {
    const fx = sin(car.h), fz = -cos(car.h), hl = h.body.length / 2, hw = h.body.width / 2
    const at = (along, right) => ({ x: car.x + fx * along - fz * right, z: car.z + fz * along + fx * right })
    const dx = p.x - car.x, dz = p.z - car.z, along = dx * fx + dz * fz, right = -dx * fz + dz * fx, way = []
    if (right > -hw - 0.3 && abs(right) < hw + 25) {
      const end = (along >= 0 ? 1 : -1) * (hl + 0.75)
      if (right > hw) way.push(at(end, hw + 0.7))
      way.push(at(end, -hw - 0.7))
    }
    way.push(at(DOOR, -hw - 0.6))
    return way
  }
  const door = () => doorWay({ x: car.x + cos(car.h) * -9, z: car.z + sin(car.h) * -9 }).at(-1)

  const people = {
    get marshal() { return post?.marshal ?? null },
    get shown() { return post?.line.length ?? 0 },
    get coming() { return coming.length },
    due: (seatsOf) => coming.reduce((n, c) => n + seatsOf(c.type), 0),
    get hands() { return hands },
    door,
    open(kerb) {
      people.close()
      const at = spot(kerb, 3.4, 1.2)
      post = { kerb, marshal: null, line: [], in: 0, face: kerb.h + (kerb.side > 0 ? 0 : Math.PI) + Math.PI / 2 }
      const p = make('plain', at.x, at.z, post.face)
      // The marshal: a grown man in an orange vest, pointing people to the door.
      if (p) { walkers.dress(p, 'worker', VEST, 0x2c3e5e); p.act = 6; post.marshal = p }
    },
    close() {
      if (!post) return
      if (well(post.marshal)) walkers.release(post.marshal)
      for (const o of post.line) if (well(o.p)) walkers.release(o.p)
      post = null
    },
    // A place at the rank for the board with its name.
    sign: (kerb) => spot(kerb, 6.2, 0.9),
    frame(dt, { queue = 0, type = () => 'plain' } = {}) {
      if (post) {
        if (post.marshal && !well(post.marshal)) post.marshal = null
        post.line = post.line.filter((o) => well(o.p))
        // One at a time, from further down the pavement, and the queue moves up as its head walks off.
        if ((post.in -= dt) <= 0 && post.line.length < min(HEAD, queue)) {
          const first = !post.full, i = post.line.length, to = slot(i), t = type(), from = first ? to : spot(post.kerb, -9 - 8 * random(), 2)
          post.in = first ? 0 : 0.9 + random()
          const p = city.inBuilding(from.x, from.z) ? null : make(t, from.x, from.z, post.face)
          if (p) { if (!first) lead(p, [to], post.face); p.act = first ? pick([0, 1, 3, 3, 0]) : 0; post.line.push({ p, type: t, i }) } else post.in = 1.5
        }
        if (post.line.length >= min(HEAD, queue)) post.full = true
        post.line.forEach((o, i) => {
          if (o.i === i) return
          o.i = i
          lead(o.p, [slot(i)], post.face)
        })
      }
      // On the way to the door.
      for (let i = coming.length - 1; i >= 0; i--) {
        const c = coming[i]
        if (c.p && !well(c.p)) { coming.splice(i, 1); c.lost?.(c.type); continue }
        if (moving) continue
        c.t += dt
        if (c.p && (c.seen !== people.seen)) { c.seen = people.seen; lead(c.p, doorWay(c.p), null, c.run) }
        const d = c.p ? hypot(c.p.x - people.at.x, c.p.z - people.at.z) : 0
        if (c.p ? d < 0.85 || c.t > c.most : c.t > c.most) {
          coming.splice(i, 1)
          if (c.p) walkers.remove(c.p)
          c.done?.(c.type)
        }
      }
      // Getting out: one, and then the next.
      if (leaving.length && (leaving[0].t -= dt) <= 0) {
        const { type } = leaving.shift(), d = door(), p = make(type, d.x, d.z, car.h - Math.PI / 2)
        if (p) {
          const r = city.nearestRoad(car.x, car.z, 30, (e) => !e.dead), back = random() < 0.5 ? -1 : 1
          if (r) {
            const same = cos(car.h - r.h) >= 0 ? 1 : -1, fx = sin(r.h) * same, fz = -cos(r.h) * same, w = r.e.width / 2 + 1.7
            const on = (along) => ({ x: r.x + fx * along + fz * w, z: r.z + fz * along - fx * w })
            lead(p, [on(0.6), on(back * (9 + 8 * random()))])
            going.push({ p, t: 14 })
          } else walkers.release(p)
        }
        if (leaving.length) leaving[0].t = 0.55 + (leaving[0].type === 'gogo' ? 1.2 : 0)
      }
      for (let i = going.length - 1; i >= 0; i--) {
        const g = going[i]
        if (!well(g.p)) going.splice(i, 1)
        else if ((g.t -= dt) <= 0 || g.p.leg >= g.p.path.length - 1) { walkers.release(g.p); going.splice(i, 1) }
      }
      for (let i = hands.length - 1; i >= 0; i--) if (!well(hands[i].p)) hands.splice(i, 1)
    },
    at: { x: 0, z: 0 }, seen: 0,
    // Each frame, before frame(): the door goes where the taxi goes, and nobody runs after a moving one.
    hold(on) {
      if (on !== moving) {
        moving = on
        for (const c of coming) if (c.p) { if (on) lead(c.p, [{ x: c.p.x, z: c.p.z }]); else c.seen = -1 }
      }
      const d = door()
      if (hypot(d.x - people.at.x, d.z - people.at.z) > 0.4) { people.at = d; people.seen++ }
    },
    // seats: how many are free. A trader with stock lets the next one go first when there is only one.
    first(seats, seatsOf) {
      const i = post ? post.line.findIndex((o) => seatsOf(o.type) <= seats) : -1
      return i < 0 ? null : post.line.splice(i, 1)[0]
    },
    // one: { p, type } from first(), or { type } for somebody who comes from further off.
    fetch(one, { run = false, far = 0, done, lost } = {}) {
      let p = one.p ?? null
      if (!p && post) { const from = spot(post.kerb, -far - 5 * random(), 2); if (!city.inBuilding(from.x, from.z)) p = make(one.type, from.x, from.z, post.face) }
      else if (!p && far) {
        // At the kerb: out of a gate somewhere beside the taxi.
        const d = door(), dx = d.x - car.x, dz = d.z - car.z, l = sqrt(dx * dx + dz * dz) || 1, along = (random() - 0.5) * 7
        const x = d.x + (dx / l) * far + sin(car.h) * along, z = d.z + (dz / l) * far - cos(car.h) * along
        if (!city.inBuilding(x, z)) p = make(one.type, x, z, car.h + Math.PI / 2)
      }
      const d = p ? hypot(p.x - car.x, p.z - car.z) : 0
      coming.push({ p, type: one.type, t: 0, most: p ? 4 + d / (run ? 2.6 : 0.9) : 1.6 + random(), run, seen: -1, done, lost })
      return p
    },
    // Those who were on their way when the taxi left: back to where they stood.
    leave() {
      const n = coming.length
      for (const c of coming.splice(0)) if (well(c.p)) walkers.release(c.p)
      return n
    },
    off(types) { for (const type of types) leaving.push({ type, t: leaving.length ? 0.55 : 0.15 }) },
    raise({ x, z, face, type }) {
      const p = make(type, x, z, face)
      if (!p) return null
      p.act = 6
      const o = { p, type }
      hands.push(o)
      return o
    },
    drop(o, { gone = false } = {}) {
      const i = hands.indexOf(o)
      if (i >= 0) hands.splice(i, 1)
      if (well(o.p)) { if (gone) walkers.remove(o.p); else walkers.release(o.p) }
    },
    clear() {
      for (const list of [coming, going, hands, post?.line ?? []]) for (const o of list) if (o.p) walkers.remove(o.p)
      if (post?.marshal) walkers.remove(post.marshal)
      coming.length = leaving.length = going.length = hands.length = 0
      post = null
      moving = false
    },
  }
  return people
}
