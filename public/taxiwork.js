// The taxi trade on the road. The rules are in taxi.js, the ways in taxiway.js, the words in taxitalk.js; the people on
// the pavement are led by taxipeople.js, those in the seats are taxiseats.js, and what else is drawn comes from
// taxiview.js. Here a load is taken on and driven.
//
// In the Vaya 16 a load comes from a rank or from the kerb. At a rank the marshal asks which line; people walk to the
// door one after the other for as long as the taxi stands there, a hoot brings one more, and driving off starts the
// trip. At the kerb (key 1 on the job board) the few people who wait there get in and the way is chosen for them. On
// the road they call their stops, pass money forward, put up a hand at the kerb, and say what they think of the driving.
import { createTaxi, createTrip, cleanRanks, lineEnds, routesOf, expressRoutes, expressFare, fuelSurcharge, signTo, flow, waiting, anybody, fareFor, charterOf, charterPay, charterRiderType, TYPES, SIGNS, SEATS, MOST, ENOUGH, REACH, CHANGE, PERMIT, FINES, LADDER } from './taxi.js'
import { priceOn } from './fuel.js'
import { planWay, onward, kerbAt, landing, land, ruler } from './taxiway.js'
import { createTongue } from './taxitalk.js'
import { createTaxiPeople } from './taxipeople.js'
import { createTaxiView } from './taxiview.js'
import { createTaxiBoard } from './taxiboard.js'
import { createHeadCount } from './taxikss.js'
import { createFeud } from './taxifeud.js'
import { createSignwriter } from './taxisign.js'
import { createSeats } from './taxiseats.js'
import { READ } from './taxidress.js'
import { ASSOCIATIONS, colourOf, ownerOf } from './taxiassoc.js'
import { contacts, readTime } from './missionbeats.js'
import { traffic as roadsAt } from './rhythm.js'

const { abs, atan2, cos, floor, hypot, max, min, round, sin, PI } = Math
export const TAXI = 0 // the Vaya 16's place in the garage
const SEE = 330 // metres at which a rank has its people
const CALL = [60, 140] // metres ahead that somebody calls a stop
const HANDS = { rank: [250, 450], kerb: [200, 330] } // metres between two raised hands
const LOST = 3 // seconds beside the way before it is planned again
const FEAR = 4 // seconds a full taxi stands still with blue lights behind it before they all get out
const SHOOK = 10 // rand from everybody when he loses them
const PARTY = 14 // people on a charter
const ON = 10 // metres past the middle of a rank that the taxi stands, clear of the fruit stalls
const ONCE = new Set(['song', 'radio', 'asleep', 'flying']) // said once a trip, or it is a nag
const YELLOW = '#ffce38', MINT = '#31eac4'
const wrap = (a) => a - 2 * PI * round(a / (2 * PI))
const baseSeatsOf = (type) => TYPES[type]?.seats ?? 1

export function createTaxiWork(h) {
  const { car, city, chase, prompts, random, el, button, money } = h
  const taxi = createTaxi(h.storage ?? null), tongue = createTongue(random), people = createTaxiPeople(h), view = createTaxiView(h), inside = createSeats(h), nobody = []
  // The points of the pack itself, and of those added to it (world.js, places.json) only the taxi ranks: every line of
  // these was planned once over the real streets.
  const { places, mapped = h.manifest.pois } = h.manifest, pois = mapped.concat(h.manifest.pois.filter((p) => p[1] === 'rank' && !mapped.includes(p)))
  const ranks = cleanRanks(pois, places), ends = lineEnds(ranks, pois, places), expresses = expressRoutes(ranks), known = new Map(), kerbs = new Map(), left = new Map()
  const byId = new Map(ranks.map((r) => [r.id, r])), marshal = contacts.marshal
  const linesOf = (r) => { if (!known.has(r.id)) known.set(r.id, routesOf(r, ends)); return known.get(r.id) }
  const expressFrom = (r) => (r ? expresses.filter((e) => e.from === r.id) : expresses)
  const surcharge = () => { try { return fuelSurcharge(priceOn(h.calendar.date)) } catch { return 0 } }
  const seatsOf = (type) => (type === 'trader' && writer?.dress?.rack ? 1 : baseSeatsOf(type))
  const far = (p) => hypot(p.x - car.x, p.z - car.z)
  const plan = (from, to) => feud.plan(from, to)
  const inTaxi = () => h.build.vehicle === TAXI
  const free = () => !h.job && !h.mission && !h.travelling && !h.bust && !h.wreck && chase.heat <= 0
  const km = (m) => (m >= 995 ? (m / 1000).toFixed(1) + ' km' : max(0, 10 * round(m / 10)) + ' m')

  // ---- the ranks ------------------------------------------------------------------------------------------------
  const flowAt = (r, line = null) => { const hour = feud.hour(r); return flow(r.size, roadsAt(h.calendar.date, floor(hour)).density, { hour, date: h.calendar.date, wet: h.wet, long: line?.length === 'long', strike: feud.strike, boost: taxi.boost(r) * feud.boost(r) * writer.dress.crowd }) }
  function queueAt(r) {
    const l = left.get(r.id)
    return waiting(r, flowAt(r), { day: h.day, hour: h.hour, left: l ? l.n : null, since: l ? h.now - l.at : 0, most: l?.most })
  }
  const nearest = (n = 1, from = car) => ranks.map((r) => ({ r, d: hypot(r.x - from.x, r.z - from.z) })).sort((a, b) => a.d - b.d).slice(0, n)
  // Where the taxi stands at a rank, once its streets are there: past the fruit stalls (streetTrade.js), so that the
  // queue stands in front of those and not the taxi.
  function kerbOf(r) {
    if (!kerbs.has(r.id)) { const k = kerbAt(city, r.x, r.z, 260, ON); if (k) kerbs.set(r.id, { x: k.x, z: k.z, h: k.h, side: k.side, half: k.half }) }
    return kerbs.get(r.id) ?? null
  }
  let post = null, lookIn = 0, callIn = 3, hush = false, pause = 0, trainAt = -999, painter = false, shown = false // post: the rank near the car; painter: he has heard of the signwriter; shown: and of ranks
  // hush: they did not want to load; pause: the marshal waits until the card of the last trip is read; trainAt: when a train last emptied itself beside the rank
  const who = () => anybody(random, h.hour, h.calendar.date.getDay())
  function look() {
    const near = !h.travelling && nearest()[0], r = near && near.d < SEE ? near.r : null
    if (post && post.rank !== r) { people.close(); view.rank(null); post = null }
    // A train that stands at the platform beside a rank puts half a taxi of people on the pavement.
    if (post) {
      const train = h.trains?.near?.(r.x, r.z, 150)
      if (train && train.speed < 0.5 && h.now - trainAt > 90) {
        const n = 6 + floor(random() * 7)
        trainAt = h.now
        if (load?.phase === 'loading' && load.rank === r) load.stock += n
        else left.set(r.id, { n: queueAt(r) + n, at: h.now, most: 40 })
        if (inTaxi() && far(post.kerb) < 90) h.say('A train came in  ·  ' + n + ' more people at ' + r.name, 4)
      }
    }
    if (!r || post) return
    const kerb = kerbOf(r)
    if (!kerb || far(kerb) > SEE) return
    post = { rank: r, kerb }
    hush = false
    people.open(kerb)
    const at = people.sign(kerb)
    view.rank({ x: at.x, z: at.z, h: kerb.h + (kerb.side > 0 ? 0 : PI), name: r.at, line: linesOf(r).map((l) => l.name).join('  ·  '), colour: colourOf(r), band: ASSOCIATIONS[ownerOf(r)]?.name })
    // The sat-nav brought him here by the map; the kerb is where they load.
    if (h.gps?.name === r.name && hypot(h.gps.x - kerb.x, h.gps.z - kerb.z) > 8) h.setGps(r.name, kerb.x, kerb.z)
  }
  const there = () => !!post && far(post.kerb) <= REACH
  const roadOf = (l) => l.driven ?? round(l.straight * 1.4)
  // The marshal's question. Driving on is an answer; a hoot asks again.
  function offer() {
    const r = post.rank, n = queueAt(r), owner = feud.say(r)
    if (h.gps?.name === r.name) h.clearGps()
    if (feud.closed(r)) { hush = true; return feud.refused(r) }
    const sur = surcharge(), fareMul = feud.fareAt(r)
    const exp = taxi.long ? expressFrom(r) : []
    prompts.ask({
      id: 'taxi-line', who: marshal.name, colour: marshal.colour, seconds: 30, wait: 6,
      text: r.name + (owner ? '  ·  ' + owner : '') + '. ' + n + (n === 1 ? ' person waits' : ' people wait') + (sur ? '  ·  petrol hike +R' + sur : '') + '. Which line, driver?',
      options: linesOf(r).map((l) => ({
        label: l.name, side: 'hustle', note: l.length === 'long' && !taxi.long ? 'For a ' + LADDER[1].name : round(roadOf(l) / 1000) + ' km  ·  ' + money(2 * round((fareFor(roadOf(l), { surcharge: sur }) * fareMul) / 2)),
        can: () => l.length !== 'long' || taxi.long, fn: () => { take(l) },
      })).concat(exp.slice(0, 1).map((e) => ({
        label: e.label, side: 'heart', note: round((e.straight * 1.35) / 1000) + ' km  ·  ' + money(round(expressFare(e.straight * 1.35, e.fareMult, sur) * fareMul)),
        fn: () => { take(e) },
      }))),
      pass: () => { hush = true; return 'Hoot when you want a load.' },
    })
    if (!painter && taxi.trips > 2 && writer.news(r)) { painter = true; h.say('A signwriter works at this rank: slogans, sound and seats  ·  J, Taxi', 7) }
  }

  // ---- a load -----------------------------------------------------------------------------------------------------
  let load = null, after = null, ran = taxi.permitLeft(h.played) > 0 // ran: there was a permit when the last trip ended
  const talkLines = []
  let line = null, lineUntil = 0, clipUntil = 0, spoke = -99
  const lastOf = {}
  // What somebody says. Remarks wait for a quiet moment and are dropped when there is none; a must goes first.
  function tell(kind, { type = 'plain', to = load?.line.name ?? '', n = 0, must = false, name = null } = {}) {
    const now = h.now
    if (!load || (!must && (line || talkLines.length || now - spoke < 6 || now - (lastOf[kind] ?? -99) < 22))) return
    if (ONCE.has(kind)) { if (load.told.has(kind)) return; load.told.add(kind) }
    const l = tongue.line(kind, { type, to, n })
    if (!l) return
    lastOf[kind] = now
    const item = { who: l.told ? null : name ?? tongue.name(type), text: l.text, clip: l.clip }
    if (must) { talkLines.unshift(item); if (line && !line.must) line = null; item.must = true } else talkLines.push(item)
  }
  const byMarshal = { name: marshal.name, must: true }
  // In the place of the talk of a job (missionbeats.js createDirector): the box on the screen asks it every frame.
  const talk = {
    knocks: 0, arrive() {},
    get held() { return (h.stage.busy ?? 0) > 0 && h.now > clipUntil && !line },
    frame(dt, s) {
      if (line) {
        if (h.now < lineUntil) return undefined
        line = null
        spoke = h.now
        if (!talkLines.length) return null
      }
      const next = talkLines[0]
      if (!next || (!s.quiet && !next.must)) return undefined
      line = talkLines.shift()
      lineUntil = h.now + readTime(line.text)
      if (line.clip && s.quiet) clipUntil = h.now + (h.stage.scene(line.clip, { rank: 0 }) ?? 0) + 0.3
      return [line.who, line.text]
    },
  }

  function begin(l, name, text) {
    talkLines.length = 0
    line = null
    after = null
    prompts.close('taxi-next')
    prompts.close('taxi-line')
    h.begin({ id: 'taxi-' + l.kind, kind: 'run', from: 'taxi', name, text, head: 'Everybody out' }, { run, routing: true })
    load = Object.assign(l, { job: h.job, trip: null, way: null, asked: h.now, off: 0, stop: null, hand: null, handAt: 0, out: null, v: car.speed, turn: car.h, brake: 0, lean: 0, blow: 0, hole: -9, dent: -9, worst: '', fear: 0, chased: false, shook: false, broken: null, short: null, ask: 7, tale: 12, told: new Set(), done: 0 })
    h.job.beats = { open: null, won: null, lost: null }
    h.job.talk = talk
    return load
  }
  // The load of a rank (standard or Inter-City Express corridor).
  function take(l) {
    if (!post || !free() || !inTaxi() || feud.closed(post.rank)) return
    begin({ kind: l.express ? 'express' : 'rank', phase: 'loading', rank: post.rank, kerb: post.kerb, line: l, stock: queueAt(post.rank), fresh: 0, gap: 0.6, hoots: 0 }, post.rank.name, (l.express ? 'Express: ' : 'Load for ') + l.name)
    lay(load, [l.name, l.x, l.z]).then((ok) => { if (ok === false) lose('No way to ' + l.name + ' today') })
    tell(l.express ? 'express' : 'call', byMarshal)
    feud.loading(load)
    if (!taxi.trips) h.say('Stand still while they get in  ·  hoot (2) for one more  ·  ' + SEATS + ' is full  ·  drive off when you like', 8, { level: 'story' })
  }
  // The few people who wait where the taxi stands. The first way goes to a rank when there is one at the right distance,
  // so that there is a proper load at the other end.
  function ready() {
    if (h.job || h.mission || h.travelling || !inTaxi()) return false
    h.closePanel()
    if (chase.heat <= 0 && !h.bust && !h.wreck) return true
    h.say(h.wreck ? 'Not in a wreck' : 'Nobody gets in with blue lights behind you. Lose KSS first', 4)
    return false
  }
  async function kerb() {
    if (!ready()) return
    const rank = nearest(6).filter(({ r, d }) => d > 1200 && d < 3400 && r !== post?.rank).map(({ r, d }) => ({ name: r.at + ' rank', x: r.x, z: r.z, to: r.id, d }))
    const l = begin({ kind: 'kerb', phase: 'riding', rank: null, line: { name: 'the next rank', sign: 'down', length: 'short' } }, 'Kerb load', 'The people who wait here')
    const types = Array.from({ length: 5 + floor(random() * 3) }, who)
    if (car.speed < 1) for (const type of types.slice(0, h.low ? 1 : 3)) people.fetch({ type }, { far: 3.5 })
    const tried = new Set()
    for (let i = 0; i < 6 && load === l; i++) {
      const p = i < rank.length && (i === 0 ? random() < 0.7 || !taxi.trips : random() < 0.5) ? rank[i] : h.place(1600 + random() * 1600)
      if (!p || tried.has(p.name)) continue
      tried.add(p.name)
      Object.assign(l.line, { name: p.name, x: p.x, z: p.z, end: null, to: p.to ?? null, sign: signTo(p.x, p.z, p.kind) })
      if (await lay(l, [p.name, p.x, p.z]) === false) continue
      if (load !== l) return
      for (const type of types) board(type)
      l.trip.leave()
      kss.begin()
      feud.barricade(l)
      h.say(l.trip.carried + ' people for ' + p.name + '  ·  ' + SIGNS[l.line.sign].name + ' at the kerb is one more', 6)
      if (l.trip.riders.some((r) => r.type === 'sleeper')) tell('asleep')
      else if (random() < 0.4) tell('money')
      else writer.remark(tell)
      return
    }
    if (load === l) lose('No street from here to anywhere they want to go. Try another place')
  }
  // A load that was booked: one party, one sum, one thing to look after (taxi.js CHARTERS).
  const party = () => {
    const c = charterOf(h.day), l = linesOf(nearest()[0].r).at(-1), metres = hypot(l.x - car.x, l.z - car.z) * 1.4
    return { c, to: l.name, x: l.x, z: l.z, sign: l.sign, metres, pay: charterPay(metres), open: taxi.mayCharter && taxi.chartered !== h.day && metres > 3000 }
  }
  async function charter() {
    const p = party()
    if (!p.open || !ready()) return
    const l = begin({ kind: 'charter', phase: 'riding', rank: null, party: p, line: { name: p.to, sign: p.sign, length: 'long', x: p.x, z: p.z, to: null } }, p.c.name, 'To ' + p.to)
    if (car.speed < 1) for (let i = 0; i < (h.low ? 2 : 4); i++) people.fetch({ type: charterRiderType(p.c, i) }, { far: 3.5 })
    const ok = await lay(l, [p.to, p.x, p.z])
    if (ok === false) return lose('No street from here to ' + p.to)
    if (!ok || load !== l) return
    taxi.charter(h.day)
    for (let i = 0; i < PARTY; i++) l.trip.board(charterRiderType(p.c, i))
    l.trip.leave()
    h.say(p.c.name + ' to ' + p.to + '  ·  ' + p.c.rule, 8, { level: 'story' })
  }
  // One who gets in, and what he brings with him.
  function board(type, squeeze = false) {
    const r = load.trip.board(type, { squeeze })
    if (!r) return null
    if (r.type === 'short') load.short ??= r
    tell('in', { type: r.type })
    return r
  }

  // ---- the way ------------------------------------------------------------------------------------------------------
  // Plans it from where the taxi is; false when there is none, null when the load is gone by then. After getting lost
  // the trip goes on where it was: base and k turn metres of the new road into metres of the trip.
  async function lay(l, stop) {
    if (l.laying) return null
    l.laying = true
    const alive = () => load === l && h.running, [name, x, z] = stop, end = l.line.end ??= await landing(h.readStreets, x, z, l.line.to ? ON : 0).catch(() => null)
    const way = alive() && await planWay(plan, { x: car.x, z: car.z }, end ? [name, end.x, end.z] : stop, { roads: h.overview.roads, alive }).catch(() => null)
    l.laying = false
    if (!alive()) return null
    if (!way) return false
    const found = end ? land(way, end) : way
    const route = onward(city, car, found), rule = ruler(route), again = !!l.trip
    if (!again) {
      if (!l.party && l.kind !== 'mediator' && l.kind !== 'mini-mediator') writer.dress.drive(l.line.name)
      const fareMult = feud.fareAt(l.rank) * (l.line.fareMult ?? 1)
      l.trip = createTrip({
        metres: rule.total, random, hour: h.hour, weekday: h.calendar.date.getDay(), kerb: l.kind === 'kerb',
        start: writer.mood(), boom: writer.dress.boom, rate: taxi.rate, helper: taxi.helper,
        times: fareMult, cut: feud.cut(l.rank), fixed: l.party?.pay ?? 0,
        surcharge: surcharge(), roofRack: writer.dress.rack, bullbar: writer.dress.bullbar, stops: l.party?.c?.stops ?? 0,
      })
      l.line.driven = round(rule.total)
      l.handAt = 180
    }
    const base = l.done, rest = l.trip.metres - base
    l.way = { route, rule, base, k: again && rule.total > 1 ? rest / rule.total : 1, at: 0, off: 0 }
    l.off = 0
    // Where a stop is called was a place on the old way.
    if (l.stop) l.stop.place = null
    drop()
    Object.assign(l.job, { route, stops: [route.stop], legs: [route], step: 0, routing: false })
    feud.laid(l)
    return true
  }
  // Where on the way the taxi is: near where it was, unless it has cut a corner and joined it further on.
  function follow(dt) {
    const l = load, w = l.way
    let f = w.rule.along(car.x, car.z, w.at - 80, w.at + 350)
    if (f.off > 40) { const on = w.rule.along(car.x, car.z, w.at - 80); if (on.off < 25) f = on }
    w.off = f.off
    if (f.off < 60) w.at = f.at
    l.done = max(l.done, min(l.trip.metres, w.base + w.at * w.k))
    l.off = f.off > 42 && car.speed > 3 ? l.off + dt : max(0, l.off - dt)
    if (l.off > LOST && !l.laying && h.now - l.asked > 6) { l.asked = h.now; l.off = 0; lay(l, [l.line.name, l.line.x, l.line.z]) }
  }
  const road = (at) => (at - load.done) / load.way.k // metres of road to a place of the trip

  // A place beside the road for a stop or a hand, clear of the corners: at, metres of the trip. null while its streets are not there.
  function beside(at, tries = [0, 14, 28, 42]) {
    const { rule, base, k } = load.way
    for (const more of tries) {
      const p = rule.at((at - base) / k + more), r = city.nearestRoad(p.x, p.z, 14, (e) => e.kind >= 1 && e.kind <= 8 && !e.dead)
      if (!r || r.e.flags & (h.F.bridge | h.F.tunnel | h.F.roundabout) || (min(r.s, r.e.len - r.s) < 13 && r.e.len > 34)) continue
      const same = cos(p.h - r.h) >= 0 ? 1 : -1, H = r.h + (same > 0 ? 0 : PI), w = r.e.width / 2
      const on = (out) => ({ x: r.x - cos(H) * (w + out), z: r.z - sin(H) * (w + out) })
      return { at: at + more * k, x: r.x - cos(H) * w * 0.5, z: r.z - sin(H) * w * 0.5, h: H, on, name: r.e.name ?? '', kind: r.e.kind }
    }
    return null
  }
  // What they call it: after a robot or a corner that lies just before it, by the garage, or by whatever stands there.
  function calls(at) {
    const { rule, base, k } = load.way, m = (at - base) / k
    let corner = false
    for (let back = 6; back < 62; back += 8) {
      const p = rule.at(m - back)
      for (const node of near(p, 9)) { if (node.signal) return 'robot'; if (node.edges.length > 2) corner = true }
    }
    const p = rule.at(m)
    for (const t of city.tiles.values()) if (t.points.some((q) => q.kind === 5 && hypot(q.x - p.x, q.z - p.z) < 45)) return 'garage'
    return corner ? 'corner' : 'street'
  }
  function near(p, reach) {
    const r = city.nearestRoad(p.x, p.z, 14, (e) => !e.dead)
    return r ? [r.e.a, r.e.b].map((id) => city.nodes.get(id)).filter((n) => n && hypot(n.x - p.x, n.z - p.z) < reach) : []
  }
  const SAID = { robot: 'After the robot', corner: 'After the corner', garage: 'By the garage', street: 'By the kerb' }

  // ---- loading ------------------------------------------------------------------------------------------------------
  function loading(dt) {
    const l = load, t = l.trip, still = car.speed < 0.8, d = far(l.kerb)
    if (d > 32 || car.speed > 8) return leave()
    const card = { text: 'Loading for ' + l.line.name, meta: !t ? 'The marshal looks for a way' : '', progress: t ? min(1, t.taken() / SEATS) : 0 }
    if (!t) return card
    if (feud.busy) return { ...card, meta: 'Boxed in' }
    const due = people.coming, hoots = feud.hoots(l.rank), room = SEATS - t.taken() - people.due(seatsOf)
    if (still && d <= REACH) {
      l.fresh += (flowAt(l.rank, l.line) / 60) * dt
      if (l.fresh >= 1) { l.fresh--; l.stock++ }
      if ((l.gap -= dt) <= 0 && room > 0 && l.stock > 0) { l.stock--; l.gap = 1.1; send(room) }
    }
    const n = t.taken()
    if (n >= SEATS && !l.full) { l.full = true; tell('full', byMarshal); h.stage.play('body-thud', 0.3, 1.4) }
    card.meta = n + ' of ' + SEATS + (n > SEATS ? '  ·  ' + (n - SEATS) + ' too many' : n === SEATS ? '  ·  Full. Drive' : !still ? '  ·  Stand still' : l.hoots < hoots ? '  ·  2 to hoot' : '  ·  ' + (due ? due + ' coming' : n >= ENOUGH ? 'or fill up on the road' : 'they come as they come'))
    if ((callIn -= dt) <= 0 && people.marshal) { callIn = 7 + 4 * random(); shout(l.line.name) }
    return card
  }
  // One of the queue sets out for the door; somebody from further off when nobody is shown.
  function send(room, { run = false, squeeze = false } = {}) {
    const l = load, one = people.first(room, seatsOf) ?? { type: ((t) => (seatsOf(t) > room ? 'plain' : t))(who()) }
    people.fetch(one, { run, far: run ? 14 : 7, done: (type) => { if (load === l && l.trip) board(type, squeeze) }, lost: () => { if (load === l) l.stock++ } })
  }
  function shout(to) {
    const m = people.marshal, l = tongue.line('call', { to })
    if (m && far(m) < 60) h.streetTalk.say(m, l.text, '', '', 0, false)
  }
  // The doors shut: from the rank on to the road.
  function leave() {
    const l = load, t = l.trip, back = people.leave()
    left.set(l.rank.id, { n: l.stock + back, at: h.now })
    if (!t || !t.aboard) { lose('You drove off empty'); return undefined }
    t.leave()
    l.phase = 'riding'
    kss.begin()
    feud.left(l)
    const n = t.taken()
    if (n > SEATS) { tell('squeezed', { must: true }); h.say(n + ' people on ' + SEATS + ' seats  ·  more fares, less mood, and a fine if ' + 'KSS counts heads', 6) }
    else if (n < ENOUGH) tell('few', { ...byMarshal, n: t.aboard })
    else { h.say(l.line.name + '  ·  ' + SIGNS[l.line.sign].name + ' at the kerb is one more for you', 5); if (surcharge() > 0 && random() < 0.5) tell('petrol'); else writer.remark(tell) }
    return riding(0)
  }

  // ---- driving ------------------------------------------------------------------------------------------------------
  function run(dt, job) {
    if (!load || load.job !== job) return null
    const card = load.phase === 'loading' ? loading(dt) : riding(dt)
    if (load?.job === job) strip()
    return card
  }
  function riding(dt) {
    const l = load, t = l.trip
    if (!t || !l.way) return { text: 'Kerb load', meta: 'Finding a street route…' }
    follow(dt)
    const w = l.way, end = l.job.route.stop, v = car.speed, now = h.now
    // At a rank they get out where the next load gets in.
    const kerb = l.line.to && post?.rank.id === l.line.to ? post.kerb : null, dEnd = min(hypot(end[1] - car.x, end[2] - car.z), kerb ? far(kerb) : Infinity)
    const goal = kerb && hypot(kerb.x - end[1], kerb.z - end[2]) < 160 ? kerb : { x: end[1], z: end[2] }
    h.beacon.visible = far(goal) < 1600
    h.beacon.position.set(goal.x, h.ground(goal.x, goal.z) + 60, goal.z)
    const nav = h.guidance(car, w.route.points), arrow = h.$('route'), rest = max(0, w.rule.total - w.at)
    arrow.hidden = false
    arrow.firstChild.style.transform = 'rotate(' + (far(goal) < 60 ? atan2(goal.x - car.x, car.z - goal.z) - car.h : nav.angle) + 'rad)'
    if (dt) {
      if (l.blow) struck(l.blow)
      feel(dt, v)
      if (blue(dt, v)) return null
      kss.frame(dt, v)
      stops(dt, v)
      hand(dt, v)
      coins(dt, v)
      tales(dt, v)
      promise()
    }
    if (dEnd < REACH && v < 1.5 && !l.out && (l.kind !== 'mediator' || feud.arrived(dt, l))) { finish(); return null }
    if (load !== l || !l.way) return null
    return {
      text: l.line.name, progress: min(1, l.done / t.metres),
      meta: km(rest) + '  ·  ' + (dEnd < REACH ? 'Stop here' : l.party ? (l.broken ? 'Half pay' : l.party.c.now(t.tally, t.metres)) : t.aboard + (t.aboard === 1 ? ' person' : ' people')),
    }
  }
  // Standing at a red robot, or behind somebody who stands there: nobody blames the driver for that.
  let jamIn = 0, jammed = false
  function jam(dt) {
    if ((jamIn -= dt) > 0) return jammed
    jamIn = 0.5
    const { traffic } = h, sign = h.$('signal'), fx = sin(car.h), fz = -cos(car.h)
    jammed = !sign.hidden && sign.className === 'stop'
    for (let i = 0; i < traffic.n && !jammed; i++) { const dx = traffic.x[i] - car.x, dz = traffic.z[i] - car.z, on = dx * fx + dz * fz; jammed = on > 0 && on < 11 && abs(dz * fx - dx * fz) < 2.4 }
    return jammed
  }
  // What the seats feel: braking and corners, speed over the limit, the music, blue lights behind.
  function feel(dt, v) {
    const l = load, t = l.trip, soft = min(1, dt * 6), r = city.nearestRoad(car.x, car.z, 30, undefined, car.y)
    if (h.now - l.dent > 0.7) { l.brake += ((l.v - v) / dt - l.brake) * soft; l.lean += ((v * abs(wrap(car.h - l.turn))) / dt - l.lean) * soft } else l.brake = l.lean = 0
    l.v = v
    l.turn = car.h
    const news = t.drive(dt, { done: l.done, v, over: v * 3.6 - (r ? r.e.speed : 16) * 3.6, brake: l.brake, turn: l.lean, music: h.radio, stars: chase.heat, stop: !!l.out || people.coming > 0 || (l.hand && l.hand.state !== 'up') || (v < 1 && (feud.held || jam(dt))) })
    for (const n of news) {
      if (n === 'brake') tell('brake', { type: t.riders.some((x) => x.type === 'gogo') ? 'gogo' : t.riders.some((x) => x.type === 'trader') ? 'trader' : 'plain' })
      else if (n === 'corner') tell('corners')
      else if (n === 'waiting') tell('waiting', { type: t.riders.some((x) => x.type === 'late') ? 'late' : 'plain' })
      else if (n === 'radio') tell('radio', { type: 'choir' })
      else tell(n)
    }
  }
  // Something was hit, in the frame before this one.
  function struck(hard) {
    const l = load, kind = l.v < 1.5 && car.speed < 4 ? 'bumped' : hard > 7 ? 'crash' : 'scrape'
    l.blow = 0
    // One crash is one crash, however many times the metal meets; only a scrape before it does not hide it.
    if (hard < 2 || (h.now - l.dent < 3.5 && (kind !== 'crash' || l.worst === 'crash'))) return
    l.dent = h.now
    l.worst = kind
    l.trip.hit(kind)
    tell(kind, { must: kind === 'crash' })
  }
  // Blue lights behind a full taxi. They want out of it: a taxi that stands still for four seconds is empty, and the
  // money goes with them. Whoever shakes them off gets ten rand from every seat, once a trip.
  function blue(dt, v) {
    const l = load
    if (chase.heat <= 0 && !h.bust) { l.fear = 0; return false }
    l.chased = true
    l.fear = v < 1 && !l.out ? l.fear + dt : 0
    if (l.fear < FEAR) return false
    const types = l.trip.riders.map((r) => r.type), { n, back } = l.trip.refund(), said = tongue.line('refund')
    people.off(types.slice(0, h.low ? 3 : 8))
    l.job.beats.lost = [tongue.name('plain'), said.text]
    lose(n + (n === 1 ? ' person' : ' people') + ' got out' + (back ? ' and took ' + money(back) + ' back' : ''))
    return true
  }
  function shook() {
    const l = load
    if (!l?.trip || !l.chased || l.shook || !l.trip.aboard) return
    l.shook = true
    const n = SHOOK * l.trip.aboard
    l.trip.tip(n)
    tell('escaped', { must: true })
    h.say('They pass the hat round  ·  ' + money(n), 4)
  }
  // What was promised with a charter, for as long as it holds.
  function promise() {
    const l = load
    if (!l.party || l.broken) return
    l.broken = l.party.c.wrong(l.trip.tally, l.trip.metres)
    if (l.broken && l.party.c.fatal) { people.off(['plain']); lose(l.broken) }
    else if (l.broken) { h.stage.play('body-thud', 0.4, 0.8); h.say(l.broken + '. Half pay: ' + money(l.party.pay / 2), 6, { level: 'story' }) }
  }
  // Somebody calls a stop; the taxi stands near it and they get out, or it drives past and they say so.
  function stops(dt, v) {
    const l = load, t = l.trip
    if (l.out) {
      // The door is open. Driving off now shuts it again.
      if (v > 1.6) { l.out = null; return }
      if ((l.out.t += dt) < l.out.need) return
      const { who: whom, off } = l.out, r = t.stop(off, whom)
      l.out = l.stop = null
      view.ring(null)
      if (!r) return
      people.off(r.out.map((x) => x.type))
      tell(off <= REACH ? 'thanks' : 'far', { type: r.out[0].type, must: true })
      if (r.tip) h.say('Tip  ' + money(r.tip), 2, { key: 'taxi-tip' })
      return
    }
    const n = t.next()
    if (!n) { if (l.stop) { l.stop = null; view.ring(null) } return }
    if (!l.stop || abs(l.stop.at - n.at) > 1) { l.stop = { at: n.at, call: CALL[0] + random() * (CALL[1] - CALL[0]), said: null, place: null }; view.ring(null) }
    const s = l.stop
    let to = road(s.at)
    if (!s.place && to < 300 && to > -40) {
      s.place = beside(s.at)
      // It moves on a little when a corner is in the way; the people move with it.
      if (s.place && s.place.at !== s.at) { for (const r of n.who) r.to = s.place.at; s.at = s.place.at; to = road(s.at) }
    }
    if (n.asleep) {
      // He does not call. A hoot wakes him.
      if (to < -60) { t.past(n.who); tell('slept', { type: 'sleeper', must: true }) }
      return
    }
    if (!s.said && to < min(190, max(s.call, v * 4.5 + 25))) {
      s.said = calls(s.at)
      tell(s.said, { type: n.who[0].type, must: true })
      if (s.place) view.ring(s.place.x, s.place.z)
    }
    const off = s.place ? hypot(s.place.x - car.x, s.place.z - car.z) : abs(to)
    // Before the stop they wait until it is there; past it, this will have to do.
    if (v < 0.8 && s.said && (off <= REACH || (to < 0 && off <= 60))) l.out = { t: 0, who: n.who, off, need: 0.9 + n.who.reduce((k, r) => k + 0.55 + (TYPES[r.type].slow ?? 0) * 0.5, 0) }
    else if (to < -60) { t.past(n.who); tell('past', { must: true }); l.stop = null; view.ring(null) }
  }
  // A hand at the kerb: the sign says where he wants to go.
  function hand(dt, v) {
    const l = load, t = l.trip, o = l.hand
    if (!o) {
      if (l.party || l.done < l.handAt || t.free < 1 || chase.heat > 0 || l.laying || road(t.metres) < 330 || kss.state === 'up') return
      const at = l.done + (150 + random() * 40) * l.way.k
      if (l.stop && abs(l.stop.at - at) < 90) { l.handAt += 40; return }
      const p = beside(at), out = p?.on(1.7), ok = random() < (writer.dress.reads(l.line.name) ? READ.yes : READ.no)
      l.handAt = l.done + (ok || !p ? 60 : 120)
      if (!p || city.inBuilding(out.x, out.z)) return
      const type = ((x) => (seatsOf(x) > t.free || x === 'sleeper' ? 'plain' : x))(who()), body = people.raise({ x: out.x, z: out.z, face: p.h + PI / 2, type })
      const sign = ok ? l.line.sign : pickOther(l.line.sign), [a, b] = HANDS[l.kind === 'kerb' ? 'kerb' : 'rank']
      l.handAt = l.done + (a + random() * (b - a)) * (feud.strike ? 0.6 : 1)
      if (body) l.hand = { body, type, sign, at: p.at, x: out.x, z: out.z, state: 'up', t: 0, ok }
      return
    }
    const to = road(o.at), d = hypot(o.x - car.x, o.z - car.z)
    o.t += dt
    if (!people.hands.includes(o.body)) { l.hand = null; return }
    if (o.state === 'up') {
      if (v < 0.8 && d < REACH && !l.out && (o.ok ? t.free >= seatsOf(o.type) : true)) {
        // To the door. The wrong one looks in first.
        o.state = 'coming'
        o.t = 0
        const p = o.body.p
        people.drop(o.body)
        people.fetch({ p, type: o.type }, { run: o.run, done: (type) => {
          if (load !== l) return
          l.hand = null
          if (o.ok) { const r = board(type); if (r) { h.say('One more for ' + l.line.name + '  ·  ' + money(r.fare), 3, { key: 'taxi-in' }); feud.hailed() } }
          else { t.mistaken(); tell('wrong', { to: SIGNS[o.sign].means, must: true }); people.off([type]) }
        }, lost: () => { if (l.hand === o) l.hand = null } })
      } else if (to < -45 || d > 260) { if (o.ok && d < 90) tell('missed'); drop() }
    } else if (v > 2.5 && d > 12) { people.leave(); l.hand = null }
  }
  const pickOther = (sign) => { const all = Object.keys(SIGNS).filter((s) => s !== sign); return all[floor(random() * all.length)] }
  function drop() { if (load?.hand) { if (load.hand.state === 'up') people.drop(load.hand.body); load.hand = null } }

  // Money comes forward. Not above 40 km/h, not in a chase and not while somebody gets off.
  function coins(dt, v) {
    const l = load, t = l.trip
    if (v > CHANGE.slow || chase.heat > 0 || h.bust || l.out || prompts.asking || (l.ask -= dt) > 0 || (l.stop?.said && road(l.stop.at) > -60)) return
    if (l.short) {
      const r = l.short, name = tongue.name('short')
      l.short = false
      l.ask = 4
      prompts.ask({ id: 'taxi-short', who: name, colour: marshal.colour, seconds: 11, wait: 60, text: 'I’m R15 short, driver. Tomorrow, neh?', options: [
        { label: 'Sharp, sit down', note: '−R15', side: 'heart', fn: () => { t.short(r, true); tell('kind', { must: true, name }); return 'The whole row heard that. Mood +3.' } },
        { label: 'The fare is the fare', note: 'Mood −5', side: 'hustle', fn: () => { t.short(r, false); tell('hard', { must: true, name }) } },
      ], pass: () => { t.short(r, true); return 'You said nothing, so he sat down.' } })
      return
    }
    const q = t.ask()
    if (!q) return
    if (t.asked === 1) tell('money', { must: true })
    const row = tongue.name('plain'), settle = (given) => {
      const a = t.answer(q, given), prize = taxi.counted(a.right)
      if (prize) t.tip(CHANGE.prize)
      if (a.right) { tell('right'); return prize ? 'Five right in a row. ' + money(CHANGE.prize) + ' on top.' : 'Right. ' + money(q.right) + ' back.' }
      if (a.little) { tell('little', { must: true }); return 'Too little. It was ' + money(q.right) + '. Mood −6.' }
      if (a.lost) { tell('much', { must: true }); return 'Too much. That was ' + money(a.lost) + ' of your own.' }
      tell('silent', { must: true })
      return 'Nobody got change. Mood −4.'
    }
    prompts.ask({ id: 'taxi-change', who: row, colour: MINT, seconds: CHANGE.seconds, wait: 60, text: money(q.note) + ' for ' + q.n + ', at ' + money(q.each) + ' each. How much back?',
      options: q.answers.map((a) => ({ label: money(a), side: 'hustle', fn: () => settle(a) })), pass: () => settle(null) })
  }
  // The uncle in the back, on a quiet stretch.
  function tales(dt, v) {
    const l = load
    if (!l.trip.riders.some((r) => r.type === 'uncle') || v < 3 || chase.heat > 0 || line || talkLines.length || h.now - spoke < 5 || (l.stop && road(l.stop.at) < 220) || (l.tale -= dt) > 0) return
    const text = tongue.story()
    l.tale = text ? 3 : 25
    if (text) talkLines.push({ who: 'Uncle', text, clip: null })
  }

  // The strip over the dash, with what matters now.
  function strip() {
    const l = load, t = l.trip
    if (!t || !t.aboard) return view.strip(null)
    const s = l.stop, to = s ? road(s.at) : Infinity, o = l.hand, n = s && t.next(), law = l.phase === 'riding' && kss.text()
    let text = '', tone = '', bar
    const theirs = l.phase === 'loading' && feud.text(l)
    if (theirs) ({ text, tone, bar } = theirs)
    else if (l.fear > 0.3) { text = 'They want to get out. Drive on'; tone = 'red'; bar = 1 - l.fear / FEAR }
    else if (law) ({ text, tone, bar } = law)
    else if (l.out) { text = 'Getting out. Stand still'; tone = 'gold'; bar = l.out.t / l.out.need }
    else if (o && o.state !== 'up') { text = 'Coming to the door. Stand still'; tone = 'mint' }
    else if (s?.said) { text = SAID[s.said] + '  ·  ' + (to > 0 ? km(to) : 'stop now'); tone = 'gold' }
    else if (n?.asleep && to < 320) { text = 'Asleep  ·  hoot (2), his stop is in ' + km(to); tone = 'gold' }
    else if (o && road(o.at) > -REACH && road(o.at) < 170) { text = SIGNS[o.sign].name.replace(/^./, (c) => c.toUpperCase()) + '  ·  ' + SIGNS[o.sign].means + (o.sign === l.line.sign ? '. Yours' : '. Not yours'); tone = o.sign === l.line.sign ? 'mint' : '' }
    else if (h.radio && t.riders.some((r) => r.type === 'choir')) { text = 'The choir wants the radio off  ·  P'; tone = 'gold' }
    else if (l.phase === 'loading') text = t.taken() >= MOST ? 'Nobody else fits. Drive' : t.taken() > SEATS ? (t.taken() - SEATS) + ' too many. KSS fines ' + money(FINES.squeeze) : t.taken() === SEATS ? 'Full. One more (2): ' + money(FINES.squeeze) + ' if caught' : l.hoots < feud.hoots(l.rank) ? 'Hoot (2) for one more, or drive' : 'Wait for more, or drive'
    else if (l.party) text = l.broken ?? l.party.c.rule
    else if (to < 420) text = 'Somebody gets out soon'
    else text = t.free ? 'Your sign: ' + SIGNS[l.line.sign].name : 'Every seat taken'
    view.strip({ taken: t.taken(), next: n && (s.said || to < 420) ? n.who.reduce((k, r) => k + r.seats, 0) : 0, seats: SEATS, fares: t.fares + t.tips - t.wrong, mood: t.mood, text, tone, bar })
  }

  // ---- the end ------------------------------------------------------------------------------------------------------
  function clear() {
    kss.clear()
    drop()
    people.leave()
    view.strip(null)
    view.ring(null)
    for (const id of ['taxi-change', 'taxi-short', 'taxi-line']) prompts.close(id)
  }
  function finish() {
    const l = load, t = l.trip, types = t.riders.map((r) => r.type), was = taxi.rank, r = t.finish({ broken: !!l.broken }), { up, record } = taxi.done(r, l.kind === 'rank' ? l.line.id : null, { hired: !!l.party }), next = taxi.next, job = l.job, cut = feud.cut(l.rank)
    clear()
    people.off(types.slice(0, h.low ? 3 : 7))
    job.beats.won = l.kind === 'mediator' || l.kind === 'mini-mediator' ? ['The mediator', tongue.line('agreed').text] : [tongue.name('plain'), tongue.line(r.mood >= 45 ? 'end' : 'sour').text]
    job.pay = r.pay
    // What the sum is made of, top to bottom, and what cost him most on the way.
    const [worst, cost] = Object.entries(r.why).reduce((a, b) => (b[1] < a[1] ? b : a), ['', -3.5])
    job.rows = (l.party ? [['Agreed', money(r.fares)], l.broken && [l.broken, 'half pay'], r.tips && ['Tips', money(r.tips)]] : [
      [r.carried + (r.carried === 1 ? ' person' : ' people'), money(r.fares)], r.tips && ['Tips', money(r.tips)], r.wrong && ['Change given away', '−' + money(r.wrong)],
      ['Mood, ' + r.mood + ' of 100', '×' + r.factor.toFixed(2)], worst && [worst.replace(/^./, (c) => c.toUpperCase()), 'mood −' + round(-cost)], r.clean && ['Clean trip', '×1.20'],
      was.rate > 1 && [was.name, '×' + was.rate.toFixed(2)], r.helped && ['The helper', '×0.90'], cut < 1 && ['Shared with ' + ASSOCIATIONS[ownerOf(l.rank)].name, '×' + cut.toFixed(2)],
    ]).concat([record && ['Your best trip', ''], next && [next.name + ' in', next.left + (next.left === 1 ? ' person' : ' people')]]).filter(Boolean)
    load = null
    after = { at: h.now + 6 }
    pause = h.now + 4.5
    h.end(true)
    feud.finished(l)
    if (up) h.cards.honour(up.name, 'Taxi driver  ·  pay ×' + up.rate + '  ·  ' + up.gives, 'gold', 7)
    // Before KSS counts heads for the first time, and when the paper has run out.
    if (taxi.trips === 2 || (taxi.trips > 2 && ran && taxi.permitLeft(h.played) <= 0)) h.say((ran ? 'Your permit has run out. ' : 'KSS counts heads now and then. ') + 'A taxi permit is ' + money(PERMIT.price) + ' for ' + PERMIT.minutes / 60 + ' hours of driving: J, Taxi', 8, { level: 'story' })
    ran = taxi.permitLeft(h.played) > 0
  }
  // The load is gone without pay: nobody got in, or everybody got out.
  function lose(why) {
    const l = load
    if (!l) return
    clear()
    load = null
    pause = h.now + 4.5
    h.end(false, why)
  }
  // Empty at the end of a line: what now?
  function again() {
    const { r, d } = nearest()[0]
    after = null
    prompts.ask({ id: 'taxi-next', who: 'The taxi', colour: YELLOW, seconds: 14, wait: 4, text: 'Empty. What now?', options: [
      { label: 'Load here', note: 'At the kerb', side: 'hustle', fn: () => { kerb() } },
      { label: 'To ' + r.name, note: km(d * 1.3), side: 'hustle', fn: () => { guide(r) } },
    ] })
  }
  function guide(r) {
    h.closePanel()
    h.say('Sat-nav  ·  ' + r.name, 3)
    const known = kerbs.get(r.id), find = known ? Promise.resolve(known) : landing(h.readStreets, r.x, r.z, ON).then((end) => end?.kerb ?? r, () => r)
    find.then((k) => { if (h.running && !h.job) h.setGps(r.name, k.x, k.z) })
  }

  const kss = createHeadCount(h, { taxi, road, beside, tell, km, load: () => load, off: (types) => people.off(types) })
  const feud = createFeud(h, {
    taxi, ranks, nearest, km, guide, tell, tongue, people, view, kerbOf, lay, begin, lose, ready, road, free, driving: inTaxi, hush() { hush = true },
    load: () => load, here: () => (there() ? post.rank : null), taxiOf: (id) => writer.others(h.buildCar({ ...h.stock, vehicle: TAXI }, { detail: h.low ? 0 : 1 }), id),
  })
  const writer = createSignwriter(h, { taxi, ranks, km, guide, driving: inTaxi, load: () => load, side: () => feud.assoc.side, assocStanding: () => feud.assoc.standing, here: () => (there() ? post.rank : null) })
  const desk = createTaxiBoard(h, {
    feud, writer, colour: colourOf, surcharge, expressFrom, take,
    taxi, ranks, linesOf, queueAt, nearest, km, kerb, guide, party, charter, driving: inTaxi, rankOf: (id) => byId.get(id) ?? null, here: () => (there() ? post.rank : null),
    // The marshal asks again, as after a hoot.
    offer() { h.closePanel(); hush = false },
  })
  return {
    taxi, ranks, linesOf, expressFrom, surcharge, queueAt, kerb, charter, party, take, guide, view, inside, folk: people, talk, kss, feud, writer, people: feud.spots, jobs: desk.jobs, papers: desk.papers, map: desk.map,
    tune(what, value) {
      if (what === 'repair' && inTaxi() && feud.repairCut() > 0) return max(value, feud.repairCut())
    },
    get load() { return load }, get post() { return post },
    frame(dt) {
      const v = car.speed
      feud.frame(dt)
      writer.frame(dt)
      if ((lookIn -= dt) <= 0) { lookIn = 0.5; look() }
      people.hold(v > 0.8)
      inside.frame(dt, load?.trip?.riders ?? nobody)
      const l = load?.phase === 'loading' ? load : null
      people.frame(dt, { queue: post ? (l ? l.stock : queueAt(post.rank)) : 0, type: who })
      const o = load?.hand
      view.hands(o && o.state === 'up' ? [{ x: o.body.p.x, y: (o.body.p._y ?? 0) + 2.15 * o.body.p.size, z: o.body.p.z, sign: o.sign, word: taxi.step < 1 ? SIGNS[o.sign].means : '', good: o.sign === load.line.sign }] : [])
      view.frame(dt, h.night, h.now)
      if (load && !inTaxi()) lose('The people stayed with the taxi')
      if (load || !inTaxi()) return
      if (there()) {
        after = null
        if (v < 0.8 && free() && !hush && !prompts.asking && h.now > pause) { if (!feud.asks()) offer() }
        else if (v > 3) prompts.close('taxi-line')
        if (people.marshal && !prompts.asking && (callIn -= dt) <= 0) { callIn = 9 + 6 * random(); const all = linesOf(post.rank); shout(all[floor(random() * all.length)].name) }
      } else {
        prompts.close('taxi-line')
        // Nobody has loaded at a rank yet: what the sign beside the road is for.
        if (post && !shown && far(post.kerb) < 160 && free() && !Object.keys(taxi.routes).length) { shown = true; h.say(post.rank.name + ' ahead  ·  stop beside the sign, and the marshal asks which line', 7, { level: 'story' }) }
        if (post && far(post.kerb) > 60) hush = false
        if (after && h.now > after.at) { if (free() && v < 14) again(); else if (!free()) after = null }
      }
    },
    heard(name, detail) {
      const l = load
      if (name === 'hoot') {
        if (!l) { if (post && there()) hush = false; return }
        const t = l.trip
        if (l.phase === 'loading') {
          if (!t || far(l.kerb) > REACH) return
          const n = t.taken() + people.coming
          if (n < SEATS && l.hoots < feud.hoots(l.rank)) { l.hoots++; send(SEATS - n, { run: true }); tell('heard', { ...byMarshal, must: false }) }
          else if (n >= SEATS && n < MOST && t.taken() >= SEATS) { send(1, { run: true, squeeze: true }); tell('shove', byMarshal) }
          else tell('deaf', { ...byMarshal, must: false })
          return
        }
        if (!t) return
        if (t.wake(350 * l.way.k).length) { tell('woken', { must: true, name: 'By the window' }); l.stop = null }
        if (l.hand?.state === 'up' && far(l.hand) < 50) l.hand.run = true
        return
      }
      if (!l?.trip || l.phase !== 'riding') return
      if (name === 'crash') l.blow = max(l.blow, detail?.strength ?? 0)
      // A wheel in a hole is heard as a blow as well, a moment before; and a hole is one hole for all four wheels.
      else if (name === 'pothole') { l.blow = 0; if (h.now - l.hole > 1.2) { l.hole = h.now; l.trip.hit('pothole'); tell('pothole') } }
    },
    noted(name) { if (name === 'escaped') shook() },
    // The car was put down somewhere: the people who were drawn are gone with the street they stood in.
    landed(x, z) {
      kss.clear()
      feud.landed()
      people.clear()
      view.rank(null)
      post = null
      lookIn = 0
      const l = load
      if (!l) return
      if (l.hand) l.hand = null
      l.out = null
      if (l.phase === 'loading') return
      if (!l.way) return
      const f = l.way.rule.along(x, z)
      if (f.off < 80) { l.way.at = f.at; const done = l.way.base + f.at * l.way.k; if (done > l.done + 150) { l.trip.skip(done); l.stop = null; view.ring(null) } } else l.off = LOST + 1
    },
    // Given up on the board, or the car wrecked: everybody out, and nobody pays.
    ended() {
      if (!load) return
      clear()
      load = null
    },
    marks() {
      const out = [], open = inTaxi() && !h.job && !h.gps, first = open ? nearest()[0].r : null
      for (const r of ranks) if (r === first || far(r) < 3200) { const k = kerbs.get(r.id) ?? r; out.push({ x: k.x, z: k.z, colour: colourOf(r), r: 4.6, edge: r === first, map: false }) }
      if (load?.stop?.place && load.stop.said) out.push({ x: load.stop.place.x, z: load.stop.place.z, colour: '#ffffff', r: 4.5, edge: true })
      if (load?.hand?.state === 'up') out.push({ x: load.hand.x, z: load.hand.z, colour: load.hand.sign === load.line.sign ? MINT : '#9aa6b5', r: 4 })
      return out.concat(feud.marks())
    },
    save: () => taxi.save(),
    dispose() { kss.dispose(); feud.dispose(); people.clear(); inside.dispose(); view.dispose(); taxi.save() },
  }
}
