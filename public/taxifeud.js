// The associations on the road (taxiassoc.js has the rules). What happens at the rank of somebody who has had enough of
// you, the grill where it is talked over, joining one of them, the day nobody drives with its blockades, and the
// mediator who can end such a day. taxiwork.js hands it the ranks and the load; nobody is hurt in any of it.
//
//   const feud = createFeud(h, work)     work: what taxiwork.js lends it (see where it is made)
//   feud.loading(load), feud.left(load), feud.hailed(), feud.finished(load)   what the load does
//   feud.boost(rank), feud.hour(rank), feud.hoots(rank), feud.cut(rank), feud.closed(rank), feud.strike, feud.fare
//   feud.plan(from, to), feud.laid(load) the sat-nav, round a blockade when he wants that; a new way is there
//   feud.news(), feud.urgent(row), feud.rows(row, again), feud.pages()    for the board and for Papers
import { planLeg } from './navigation.js'
import { TILE } from './roam.js'
import { HOOTS } from './taxi.js'
import { kerbAt, pavement, planWay, ruler, stroll } from './taxiway.js'
import { ASSOCIATIONS, IDS, JOIN, TENSION, MEETING, RULES, ALL_RULES, FLASHPOINT, CHAIR_UPGRADE, STAY, STANDING, MEDIATOR, createAssociations, ownerOf, areaOf, stayAway, stayNow, stayFare, blockadeChance, dayOf, monthOf, mediatorRanks, boxPrice, theyCome } from './taxiassoc.js'

const { abs, ceil, cos, hypot, max, min, round, sin, sqrt, PI } = Math
const RED = '#ff5d4d'
const wrap = (a) => a - 2 * PI * round(a / (2 * PI))
const PASS = 300 // rand that a blockade calls cold drink money
const LONG = 5.3 // metres of taxi across a road
const small = (text) => text.replace(/^./, (c) => c.toLowerCase())

export function createFeud(h, work) {
  const { car, city, prompts, random, money, el, actors } = h, { taxi, ranks, view, people, tell, tongue, km } = work
  const assoc = createAssociations(taxi.part('assoc'), { changed: () => taxi.dirty() })
  const far = (p) => hypot(p.x - car.x, p.z - car.z), nameOf = (id) => ASSOCIATIONS[id].name, minutes = (s) => ceil(s / 60) + ' min'
  const loud = (text, seconds = 8) => h.say(text, seconds, { level: 'story' })
  const height = (x, z) => city.surface(x, z, h.ground(x, z) + 1).y
  const horn = (n = 1) => h.stage.play('horn-taxi', 0.55 * n, 0.94 + 0.12 * random())

  // ---- the day ----------------------------------------------------------------------------------------------------
  let at = { day: 0, month: 0, stay: null, fare: 1, about: '' }, lookIn = 0, told = '', seen = 0, loads = 0 // seen: seconds of this stay-away that were played; loads: taken in them
  const strike = () => at.stay === 'today'
  function look() {
    const d = h.calendar.date, stay = stayNow(d, h.hour, assoc.over), was = at.stay
    const held = stay && stayAway(stay === 'today' || h.hour < STAY.from ? d : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12))
    at = { day: dayOf(d), month: monthOf(d), stay, about: held?.about ?? '', fare: stay === 'today' ? stayFare(held, h.hour) : 1 }
    if (was === 'today' && stay !== 'today' && assoc.over !== at.day) {
      loud('The stay-away is over. The taxis are back on the road')
      // Whoever sat at home with them all day has done something for them.
      if (assoc.side && !loads && seen > 450) { assoc.earn(5); h.say('You stood with ' + nameOf(assoc.side) + ' today  ·  standing +5', 6) }
      seen = loads = 0
    }
    assoc.calm(h.played)
    if (!stay || h.job || h.mission || h.travelling) return
    const key = stay + (stay === 'today' ? at.day : at.day + (h.hour < STAY.from ? 0 : 1))
    if (key === told) return
    told = key
    if (stay === 'tomorrow') loud('Stay-away ' + (h.hour < STAY.from ? 'today' : 'tomorrow') + ' from 05:00 to 20:00. The taxis want ' + at.about, 9)
    else {
      h.cards.honour('Stay-away', 'No taxi drives until 20:00  ·  a seat pays ×' + at.fare, 'gold', 6)
      loud('Blockades for whoever loads today. A mediator looks for a driver: J, Taxi', 9)
    }
  }
  // The taxis stay out of the traffic: none is put on the road, and those out of sight turn into something else. Where
  // the taxi has only just been put down nobody has seen the street yet, so there it is all of them.
  let fresh = true
  function quiet() {
    const t = h.traffic
    for (const k of ['town', 'freeway']) if (t.mix?.[k]?.[3]) t.mix = { ...t.mix, [k]: t.mix[k].map((w, i) => (i === 3 ? 0 : w)) }
    for (let i = 0; i < t.n; i++) if (t.kind[i] === 3 && (fresh || hypot(t.x[i] - car.x, t.z[i] - car.z) > 130)) t.kind[i] = i % 2
    fresh = false
  }

  // ---- what they say when a line is crossed -------------------------------------------------------------------------
  const sworn = new Set() // whoever has said they will come, and has not been yet
  const met = new Set() // whose ranks he has been told about
  function warn(id, line, rank) {
    const a = ASSOCIATIONS[id], n = round(assoc.tension(id))
    if (line === 'warn') { tell('noticed', { to: a.name, name: 'Rank marshal', must: true }); loud(a.name + ' has noticed you: tension ' + n + ' of 100. From ' + TENSION.talk + ' they want to talk, from ' + TENSION.box + ' they box you in. Load somewhere else and it cools', 10) }
    else if (line === 'talk') loud(a.chair + ' of ' + a.name + ' wants to talk, at a grill near ' + rank.name + ': J, Taxi', 8)
    else if (line === 'box') { sworn.add(id); loud(a.name + ' has had enough: they box you in at their ranks  ·  J, Taxi', 9) }
    else loud(rank.name + ' is closed to you for ' + minutes(assoc.closedFor(rank, h.played)) + '. ' + a.chair + ' still talks: J, Taxi', 9)
  }

  // ---- boxed in -----------------------------------------------------------------------------------------------------
  // Three taxis up the road behind him: one across the nose, one alongside, one behind. Until they stand there he can drive.
  let gang = null
  // Their way: up the street, and the last metres round the taxi. ends: metres ahead of the middle of the taxi, and out into the road.
  function comeFrom(ends) {
    const r = city.nearestRoad(car.x, car.z, 30, (e) => !e.dead && e.kind <= 8)
    if (!r) return null
    const same = cos(car.h - r.h) >= 0 ? 1 : -1, back = stroll(city, r, -same, 150), on = stroll(city, r, same, 150), length = (p) => ruler({ points: p }).total
    const u = length(back) >= min(90, length(on)) ? 1 : -1, way = u > 0 ? back : on
    if (length(way) < 45) return null
    const fx = sin(car.h), fz = -cos(car.h), side = (r.x - car.x) * cos(car.h) + (r.z - car.z) * sin(car.h) >= 0 ? 1 : -1
    // The street from far to near, on the left of it.
    const rule = ruler({ points: way }), lane = []
    for (let m = rule.total; m > 17; m -= 6) { const p = rule.at(m), w = min(2.2, r.e.width / 4); lane.push(p.x + cos(p.h) * w, p.z + sin(p.h) * w) }
    return ends.map((list) => ruler({ points: lane.concat(list.flatMap(([ahead, out]) => [car.x + fx * ahead * u + cos(car.h) * out * side, car.z + fz * ahead * u + sin(car.h) * out * side])) }))
  }
  function come(g) {
    const ways = comeFrom([[[-13, 2.8], [-3, 3], [3.6, 2.7], [6.7, 1]], [[-13, 2.7], [0.3, 2.45]], [[-15, 0.8], [-6.5, 0.2]]].slice(0, h.low ? 2 : 3))
    if (!ways) return false
    g.at = { x: car.x, z: car.z }
    g.cars = ways.map((rule, i) => {
      const s = max(0, 26 - 11 * i), p = rule.at(s)
      return { rule, s, a: actors.add({ id: 'taxi-gang' + i, name: nameOf(g.id), build: { vehicle: 0 }, x: p.x, z: p.z, h: p.h, mode: 'held', speed: 12, lights: true, colour: ASSOCIATIONS[g.id].colour, edge: true, look: () => work.taxiOf(g.id) }) }
    })
    return true
  }
  function glide(o, dt) {
    const left = o.rule.total - o.s, v = left < 0.05 ? 0 : min(14, sqrt(7 * left) + 0.5), c = o.a.car
    o.s = min(o.rule.total, o.s + v * dt)
    const p = o.rule.at(o.s)
    Object.assign(c, { x: p.x, z: p.z, h: c.h + wrap(p.h - c.h) * min(1, dt * 7), speed: v, vx: sin(p.h) * v, vz: -cos(p.h) * v })
    c.y = city.surface(p.x, p.z, c.y + 1.5).y
    return left
  }
  function gone() { for (const o of gang?.cars ?? []) o.a.remove(); gang = null; view.curtain(null) }
  function boxing(dt) {
    const g = gang, l = work.load()
    if (g.state === 'due') {
      if (l !== g.load || l.phase !== 'loading') { gang = null; return }
      if ((g.t -= dt) > 0 || !l.trip) return
      if (!come(g)) { gang = null; return }
      g.state = 'coming'
      horn()
      loud(nameOf(g.id) + ' is coming up the road. Drive off now, or they box you in', 7)
      return
    }
    if (g.state === 'coming') {
      let left = 0
      for (const o of g.cars) left = max(left, glide(o, dt))
      if ((g.t -= dt) <= 0) { g.t = 0.9 + 0.8 * random(); horn(0.8) }
      if (far(g.at) > 11 || l !== g.load) {
        g.state = 'away'
        sworn.delete(g.id)
        for (const o of g.cars) { o.a.mode = 'stand'; o.a.rolls = 2 }
        assoc.raise(g.id, TENSION.away)
        if (l === g.load) tell('away', { must: true })
        h.say('You were gone before they stood  ·  ' + nameOf(g.id) + ', tension ' + round(assoc.tension(g.id)), 5)
      } else if (left < 0.1) { g.state = 'boxed'; g.t = 0; h.stage.play('body-thud', 0.5, 0.8); horn(); tell('box', { name: nameOf(g.id), must: true }) }
      return
    }
    if (g.state === 'away') { if (g.cars.every((o) => o.a.dist > 150)) gone(); return }
    // They stand round him. A few words, a dark moment, and he is on the other side of the road with an empty taxi.
    const was = g.t
    g.t += dt
    const past = (s) => was < s && g.t >= s
    if (g.state === 'boxed') {
      if (l !== g.load) return gone()
      if (past(2.4)) tell('boxed', { must: true })
      if (past(4.6)) {
        g.price = min(boxPrice(assoc.tension(g.id)), h.wallet.cash)
        view.curtain(g.price ? money(g.price) : 'Empty', 'Everybody out. ' + nameOf(g.id) + (g.price ? ' takes the money' : ' looks into your wallet and feels sorry for you') + (otherSide() ? ' and turns you round.' : '.'))
      }
      if (past(7.2)) {
        if (g.price) h.charge(g.price, nameOf(g.id) + ': their line', 'people')
        l.trip.refund()
        assoc.box(g.id)
        sworn.delete(g.id)
        turnRound()
        const { id, price } = g
        gone()
        work.hush()
        work.lose('Boxed in by ' + nameOf(id) + (price ? '. They took ' + money(price) : ''))
        h.say(nameOf(id) + ' has made its point: tension ' + round(assoc.tension(id)) + '. ' + (assoc.side ? 'Your own ranks' : 'Stations and malls') + ' are open to you', 8, { level: 'story' })
      }
    }
  }
  // On to the other side of the road, facing back where he came from; a one-way street has no other side.
  const otherSide = () => { const r = city.nearestRoad(car.x, car.z, 30, (e) => !e.dead); return r && !(r.e.flags & h.F.oneway) ? r : null }
  function turnRound() {
    const r = otherSide()
    if (!r) return
    const H = cos(car.h - r.h) >= 0 ? r.h + PI : r.h, w = r.e.width / 4
    Object.assign(car, { x: r.x - cos(H) * w, z: r.z - sin(H) * w, h: H, vx: 0, vz: 0, w: 0, speed: 0 })
    car.y = city.surface(car.x, car.z, car.y + 1).y
  }

  // ---- the grill ------------------------------------------------------------------------------------------------------
  // Whoever is past sixty wants to talk, over meat, a street away from one of their ranks.
  const tables = new Map() // association: where
  let grill = null, grillIn = 0
  function tableOf(id) {
    if (!tables.has(id)) {
      const rank = work.nearest(ranks.length).find(({ r }) => ownerOf(r) === id).r, turn = (rank.id.length * 5 + rank.id.charCodeAt(0)) % 8
      tables.set(id, { rank, x: rank.x + sin((turn * PI) / 4) * 240, z: rank.z - cos((turn * PI) / 4) * 240 })
    }
    return tables.get(id)
  }
  const angry = () => assoc.list().filter((a) => a.tension >= TENSION.talk)
  const GUESTS = { crown: ['man', 0xe8d9b0], star: ['woman', 0xff8a3d], reef: ['heavy', 0x4f8fb8], jacaranda: ['lady', 0x9a7bd0], farm: ['elder', 0x5f8a4a] }
  function table() {
    if (grill && (far(grill.k) > 340 || (grill.done && far(grill.k) > 110))) { grill = null; view.grill(null); prompts.close('taxi-meeting') }
    if (grill || h.travelling) return
    for (const { id } of angry()) {
      const t = tableOf(id)
      if (far(t) > 320) continue
      const rank = work.kerbOf(t.rank)
      let k = null
      // A street of its own, not the one the rank stands in the middle of.
      for (let i = 0; i < 8 && !k; i++) { const a = (i * PI) / 4, q = kerbAt(city, t.x + sin(a) * 60 * min(i, 1), t.z - cos(a) * 60 * min(i, 1), 160); if (q && (!rank || hypot(q.x - rank.x, q.z - rank.z) > 95)) k = q }
      if (!k) continue
      t.x = k.x
      t.z = k.z
      const face = k.h + (k.side > 0 ? 0 : PI), wide = (along, out) => { const p = pavement(k, along, out); return city.inBuilding(p.x, p.z) ? pavement(k, along, min(out, 1.2)) : p }, fire = wide(0, 2.6)
      const [figure, top] = GUESTS[id], stand = (along, out, turn, more) => ({ ...wide(along, out), h: face + turn, act: 3, role: 'guest', ...more })
      grill = { id, k, asked: false, done: false, spot: { key: 'taxi-grill:' + id, kind: 'cast', x: fire.x, z: fire.z, h: face, cast: [stand(0.2, 3.7, PI / 2, { figure, top, act: 2 }), stand(-1.5, 2.8, 0.2, { figure: 'strong' }), stand(1.6, 2.4, PI - 0.3, { figure: 'worker' }), stand(-2.6, 3.6, 0.9, { figure: 'man' })].slice(0, h.low ? 2 : 4) } }
      grill.spot.n = grill.spot.cast.length
      view.grill({ ...fire, h: face, board: { ...wide(4.4, 1), h: face, name: 'Chesa nyama', line: 'Fire  ·  pap  ·  talk', colour: ASSOCIATIONS[id].colour, band: nameOf(id) } })
      if (h.gps?.name === tableName(id)) h.setGps(tableName(id), k.x, k.z)
      return
    }
  }
  const tableName = (id) => ASSOCIATIONS[id].chair + ', ' + nameOf(id)
  function toTable(id) { const t = tableOf(id); h.setGps(tableName(id), t.x, t.z); h.say('Sat-nav  ·  ' + tableName(id), 3) }
  function sit() {
    const g = grill, d = far(g.k)
    if (d > 45) g.asked = false
    if (g.done || g.asked || d > 15 || car.speed > 0.8 || !work.free() || prompts.asking) return
    const { id } = g, a = ASSOCIATIONS[id], { rank } = tableOf(id), answer = (what) => {
      const r = assoc.meet(id, what)
      g.done = true
      tables.delete(id)
      sworn.delete(id)
      if (r.pay) { h.charge(r.pay, a.name + ': the rank', 'people'); h.stage.play('cash', 0.5, 1) }
      if (r.respect) h.noted('stood-up')
      if (assoc.side) assoc.earn(2)
      if (r.crossed.length) warn(id, r.crossed.at(-1), rank)
      taxi.save()
      h.say(a.name + '  ·  tension ' + round(assoc.tension(id)) + (what === 'share' ? '  ·  ' + MEETING.share * 100 + ' % less from their ranks for ' + MEETING.trips + ' loads' : r.respect ? '  ·  they respect that' : ''), 6)
      return tongue.chair(id, what)
    }
    g.asked = true
    if (h.gps?.name === tableName(id)) h.clearGps()
    prompts.ask({ id: 'taxi-meeting', who: a.chair + ', ' + a.name, colour: a.colour, seconds: 30, text: tongue.chair(id, 'open'), options: [
      { label: 'Pay ' + money(MEETING.price), note: 'Tension ' + MEETING.to, side: 'heart', can: () => h.wallet.cash >= MEETING.price, fn: () => answer('pay') },
      { label: 'Share the route', note: '−' + MEETING.share * 100 + ' %, ' + MEETING.trips + ' loads', side: 'hustle', fn: () => answer('share') },
      { label: 'Refuse', note: 'Tension +' + MEETING.more, side: 'chaos', fn: () => answer('refuse') },
    ], pass: () => 'They finish the meat without you. The chair stays free.' })
  }

  // ---- the blockade -----------------------------------------------------------------------------------------------------
  // Taxis across a street on the way of whoever loads on a stay-away. It is on the map before he gets there, and there is
  // always a way round it.
  let block = null
  const crosses = (flat, x, y) => {
    for (let i = 2; i < flat.length; i += 2) {
      const dx = flat[i] - flat[i - 2], dy = flat[i + 1] - flat[i - 1], t = min(1, max(0, ((x - flat[i - 2]) * dx + (y - flat[i - 1]) * dy) / (dx * dx + dy * dy || 1)))
      if (hypot(flat[i - 2] + dx * t - x, flat[i - 1] + dy * t - y) < 140) return true
    }
    return false
  }
  // The streets of the map without the one that is shut. Its row stays, with no length, so that the corrections to the
  // map (roadFixes.js, by the place in the list) still find theirs.
  async function streets(tx, ty) {
    const t = await h.readStreets(tx, ty), x = block && (block.x - tx * TILE) * 10, y = block && (-block.z - ty * TILE) * 10
    if (!t || !block || x < -3000 || y < -3000 || x > 8000 || y > 8000) return t
    return { ...t, r: t.r.map((row) => (crosses(row[7], x, y) ? [...row.slice(0, 7), [row[7][0], row[7][1], row[7][0], row[7][1]]] : row)) }
  }
  const around = (from, to) => planLeg(from, to, streets).catch(() => null)
  const plan = (from, to) => (block?.state === 'round' ? around(from, to) : h.planLeg(from, to).catch(() => null))
  function unblock() { for (const a of block?.cars ?? []) a.remove(); block = null; prompts.close('taxi-block'); prompts.close('taxi-through') }
  async function barricade(l, sure = false) {
    unblock()
    if (!strike() || l.party || !l.way || (!sure && random() > blockadeChance(l.trip.metres))) return
    const { route, rule, base, k } = l.way, stop = [l.line.name, l.line.x, l.line.z]
    for (let i = 0; i < 7; i++) {
      const m = rule.total * (0.35 + 0.4 * random()), flat = rule.index(m), s = route.streets.findLast((x) => x.at <= flat)
      if (m < 700 || rule.total - m < 450 || !s?.name || s.kind < 2 || s.kind > 6 || s.round || s.link) continue
      // On a straight bit, clear of the corners.
      const from = rule.metres(s.at), next = route.streets.find((x) => x.at > flat), p = rule.at(m)
      if (m - from < 40 || (next ? rule.metres(next.at) : rule.total) - m < 40 || abs(wrap(rule.at(m - 30).h - rule.at(m + 30).h)) > 0.4) continue
      const mine = block = { load: l, x: p.x, z: p.z, h: p.h, at: base + m * k, name: s.name.replace(/^(?:[MNR]\d+;?)+ (?=.)/, ''), state: 'set', more: 0, cars: [], stand: 0 }
      const start = rule.at(m - 320), found = await planWay(around, { x: start.x, z: start.z }, stop, { roads: h.overview.roads, alive: () => block === mine })
      if (block !== mine) return
      mine.more = found ? ruler(found).total - (rule.total - m + 320) : Infinity
      if (work.load() === l && mine.more < 2600) return
      block = null
    }
  }
  // A new way after getting lost: is it still across that one?
  function laid(l) {
    const b = block
    if (!b || l !== b.load || b.state === 'round' || b.state === 'past') return
    const { rule, base, k } = l.way, on = rule.along(b.x, b.z)
    if (on.off < 40) b.at = base + on.at * k
    else { b.state = 'past'; prompts.close('taxi-block') }
  }
  function goRound() {
    const b = block, l = work.load()
    if (!b || l !== b.load) return
    b.state = 'round'
    work.lay(l, [l.line.name, l.line.x, l.line.z])
  }
  // Two or three of them, nose to tail from gate to gate.
  function build(b) {
    const r = city.nearestRoad(b.x, b.z, 18, (e) => e.kind <= 7 && !e.dead)
    if (!r || r.e.flags & (h.F.bridge | h.F.tunnel)) return unblock()
    const H = cos(b.h - r.h) >= 0 ? r.h : r.h + PI, w = r.e.width, n = min(h.low ? 2 : 4, max(2, ceil((w + 0.6) / LONG))), id = areaOf(b.x, b.z)
    b.kerb = { x: r.x, z: r.z, h: H, side: 1, half: w / 2 }
    b.id = id
    for (let i = 0; i < n; i++) {
      const out = (i - (n - 1) / 2) * (LONG + 0.2), on = i % 2 ? 1.3 : -1.3, x = r.x + cos(H) * out + sin(H) * on, z = r.z + sin(H) * out - cos(H) * on
      if (city.inBuilding(x, z)) continue
      const a = actors.add({ id: 'taxi-block' + i, name: 'Blockade', build: { vehicle: 0 }, x, z, h: H + PI / 2 + (i % 2 ? PI : 0) + 0.16 * (random() - 0.5), hazard: true, blocks: true, look: () => work.taxiOf(id) })
      if (!i) b.gate = a
      b.cars.push(a)
    }
    b.spots = [[-5.5, 1.5], [4.5, 1.6]].slice(0, h.low ? 1 : 2).map(([along, out], i) => ({ key: 'taxi-block:' + i, kind: 'group', n: 3, ...pavement(b.kerb, along, out), h: H })).filter((p) => !city.inBuilding(p.x, p.z))
  }
  function blockade(dt) {
    const b = block, l = work.load(), mine = l === b.load, d = far(b)
    if (!b.cars.length && b.state !== 'past' && d < 400 && city.has(Math.floor(b.x / TILE), Math.floor(-b.z / TILE))) { build(b); if (!block) return }
    if (!mine || b.state === 'past') { if (d > 260 || !b.cars.length) unblock(); return }
    if (!l.way || l.laying) return
    const to = work.road(b.at)
    if (b.state === 'set' && b.more && to < 1200) {
      b.state = 'told'
      horn(0.4)
      prompts.ask({ id: 'taxi-block', who: 'Stay-away', colour: RED, seconds: 15, wait: 40, text: 'Taxis across ' + b.name + ', ' + km(max(0, to)) + ' ahead. What now?', options: [
        { label: 'Go round', note: b.more > 40 ? km(b.more) + ' more' : 'Hardly longer', side: 'hustle', fn: () => { goRound(); return 'Round it, by the next street.' } },
        { label: 'Straight on', note: 'They want a word', side: 'chaos', fn: () => { b.state = 'on'; return 'Stop in front of them. They like that.' } },
      ], pass: () => { goRound(); return 'Mavis takes the next street round it.' } })
    }
    // Whoever is in front of them already has made up his mind.
    if (b.state === 'told' && d < 60) { b.state = 'on'; prompts.close('taxi-block') }
    if (!b.cars.length) return
    if (d < 75 && !b.shouted) { b.shouted = true; horn(); tell(b.id === assoc.side ? 'own' : 'nodrive', { name: nameOf(b.id), must: true }) }
    // In front of them: money moves one of them, and turning round costs nothing.
    b.stand = d < 21 && car.speed < 0.8 ? b.stand + dt : 0
    if (b.stand > 0.5 && !b.open && !prompts.asking && !b.asked) {
      b.asked = true
      prompts.ask({ id: 'taxi-through', who: nameOf(b.id), colour: ASSOCIATIONS[b.id].colour, seconds: 20, text: 'Nobody drives today, my friend. Unless you’re thirsty, like us.', options: [
        { label: 'Cold drinks for everybody', note: money(PASS), side: 'heart', can: () => h.wallet.cash >= PASS, fn: () => { if (!h.charge(PASS, 'Blockade: cold drinks', 'people')) return undefined; b.open = 0.01; h.stage.play('cash', 0.4, 1); return 'The one on the left starts his engine.' } },
        { label: 'Turn round', note: b.more > 40 ? km(b.more) + ' more' : '', side: 'hustle', fn: () => { goRound(); return 'They wave. One of them even claps.' } },
      ] })
    }
    if (d > 40) b.asked = false
    if (b.open && b.open < 1) aside(b, dt)
    // Past it, or round it: anywhere on the way beyond it.
    if (to < -22) {
      b.state = 'past'
      if (b.open) tell('through', { must: true })
      else if (d < 60) { assoc.raise(b.id, TENSION.away); h.say('Past the blockade on the pavement  ·  ' + nameOf(b.id) + ', tension ' + round(assoc.tension(b.id)), 5) }
    }
  }
  // The one on his side pulls forward and stands at the kerb further on.
  function aside(b, dt) {
    const a = b.gate, c = a?.car
    if (!c) return
    if (a.mode !== 'held') { a.mode = 'held'; a.hazard = false; b.from = { x: c.x, z: c.z, h: c.h } }
    b.open = min(1, b.open + dt / 3.2)
    const t = b.open * b.open * (3 - 2 * b.open), to = pavement(b.kerb, 18, 0.5), H = b.kerb.h, turn = wrap(H - b.from.h), s = 1 - t
    // A bend, not a straight line: forward out of the row first, then to the kerb.
    const mid = pavement(b.kerb, 9, -2.4), x = s * s * b.from.x + 2 * s * t * mid.x + t * t * to.x, z = s * s * b.from.z + 2 * s * t * mid.z + t * t * to.z
    c.speed = hypot(x - c.x, z - c.z) / max(dt, 1e-3)
    Object.assign(c, { x, z, h: b.from.h + turn * min(1, t * 1.5), vx: 0, vz: 0, y: height(x, z) })
    if (b.open >= 1) c.speed = 0
  }

  // ---- the mediator -----------------------------------------------------------------------------------------------------
  let trio = null
  // The same three all day, unless he has gone to the other end of the map.
  function mediator() {
    if (!trio || trio.day !== at.day || far(trio.ranks[0]) > 16000) trio = { day: at.day, asked: false, ...mediatorRanks(ranks, { x: car.x, z: car.z }) }
    return trio
  }
  const waits = () => strike() && assoc.mayDrive(at.day) && work.driving() && work.here() === mediator().ranks[0]
  const clockText = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
  async function mediate() {
    const m = mediator()
    if (!waits() || !work.ready()) return
    const [, b, c] = m.ranks, line = (r) => ({ name: r.name, x: r.x, z: r.z, to: r.id, sign: 'up', length: 'long' })
    const l = work.begin({ kind: 'mediator', phase: 'riding', rank: null, line: line(b), next: line(c), clock: 0, talk: 0, party: { pay: MEDIATOR.pay, c: {
      rule: 'Eight minutes, not a scratch', fatal: true,
      wrong: (t) => (t.hits ? 'A scratch. The mediator walks from here' : l.clock > MEDIATOR.seconds ? 'Eight minutes are over. The hall is empty' : null),
      now: () => clockText(max(0, MEDIATOR.seconds - l.clock)) + ' left',
    } } }, 'The mediator', 'To ' + b.name + ', then ' + c.name)
    people.fetch({ type: 'plain' }, { far: 3.5 })
    const ok = await work.lay(l, [b.name, b.x, b.z])
    if (ok === false) return work.lose('No way to ' + b.name + ' today')
    if (!ok || work.load() !== l) return
    assoc.tried(at.day)
    taxi.save()
    l.trip.board('plain')
    l.trip.leave()
    tell('mediator', { name: 'The mediator', must: true })
    loud('The mediator to ' + b.name + ' and ' + c.name + '  ·  eight minutes, and not a scratch', 7)
  }
  // At a rank on his round: he talks for a few seconds, and then to the next. true at the last one.
  function arrived(dt, l) {
    if ((l.talk += dt) < MEDIATOR.talk) return false
    if (!l.next) return true
    l.talk = 0
    Object.assign(l, { line: l.next, next: null, trip: null, way: null, done: 0, stop: null })
    tell('talked', { name: 'The mediator', must: true })
    h.say('Now to ' + l.line.name + '  ·  ' + clockText(max(0, MEDIATOR.seconds - l.clock)) + ' left', 5)
    work.lay(l, [l.line.name, l.line.x, l.line.z]).then((ok) => {
      if (ok === false) return work.lose('No way to ' + l.line.name + ' today')
      if (work.load() === l && l.trip) { l.trip.board('plain'); l.trip.leave() }
    })
    return false
  }
  function settled() {
    const { a, b, title } = assoc.settle(at.day)
    look()
    h.cards.honour('The stay-away is over', nameOf(a) + ' and ' + nameOf(b) + ' shake hands', 'gold', 7)
    loud('Back to work: the taxis are on the road again' + (title ? '. ' + nameOf(assoc.side) + ' calls you ' + small(title) : ''), 7)
  }

  // ---- NPC turf flashpoint (pre-strike emergency surge & mini-mediator) -------------------------------------------------
  const activeFlash = () => (strike() ? null : assoc.flashpoint(at.day))
  const flashAt = (rank) => { const f = activeFlash(); return !!f && !!rank && f.rankIds.includes(rank.id) }
  async function miniMediate() {
    const f = activeFlash()
    if (!f || !work.ready()) return
    const pairRanks = f.rankIds.map((id) => ranks.find((r) => r.id === id)).filter(Boolean)
    if (pairRanks.length < 2) return
    const [a, b] = pairRanks, line = (r) => ({ name: r.name, x: r.x, z: r.z, to: r.id, sign: 'up', length: 'middle' })
    const l = work.begin({ kind: 'mini-mediator', phase: 'riding', rank: null, line: line(b), clock: 0, talk: 0, party: { pay: FLASHPOINT.pay, c: {
      rule: 'Five minutes, no scratches', fatal: true,
      wrong: (t) => (t.hits ? 'A scratch. The elders walk away' : l.clock > FLASHPOINT.seconds ? 'Five minutes are up' : null),
      now: () => clockText(max(0, FLASHPOINT.seconds - l.clock)) + ' left',
    } } }, 'Flashpoint peace run', a.at + ' to ' + b.at)
    people.fetch({ type: 'plain' }, { far: 3.5 })
    const ok = await work.lay(l, [b.name, b.x, b.z])
    if (ok === false) return work.lose('No way to ' + b.name + ' today')
    if (!ok || work.load() !== l) return
    l.trip.board('plain')
    l.trip.leave()
    tell('flashpoint', { to: b.at, name: 'Rank marshal', must: true })
    loud('Mini-mediator run: ' + nameOf(f.a) + ' and ' + nameOf(f.b) + ' at ' + b.name + '  ·  five minutes, no scratches', 7)
  }
  function settledFlash() {
    const r = assoc.calmFlashpoint(at.day)
    if (!r) return
    taxi.save()
    h.cards.honour('Turf flashpoint calmed', nameOf(r.a) + ' and ' + nameOf(r.b) + ' step back from a strike', 'mint', 6)
    loud('Flashpoint settled: ' + nameOf(r.a) + ' and ' + nameOf(r.b) + ' drop their pickets' + (r.title ? '. ' + nameOf(assoc.side) + ' calls you ' + small(r.title) : ''), 7)
  }

  // ---- for the board and for Papers -------------------------------------------------------------------------------------
  function news() {
    const out = [], today = h.hour < STAY.from ? 'today' : 'tomorrow'
    if (at.stay === 'tomorrow') out.push('Stay-away ' + today + ' from 05:00 to 20:00. The taxis want ' + at.about + '. Long queues and dear seats for whoever drives anyway.')
    if (strike()) out.push('Stay-away until 20:00. The taxis want ' + at.about + '. Queues are twice as long, a seat pays ×' + at.fare + ', and there are taxis across the road here and there.')
    const f = activeFlash()
    if (f) out.push('Turf flashpoint: ' + nameOf(f.a) + ' and ' + nameOf(f.b) + ' clash in town. Emergency ×' + f.surge + ' surge fares at contested CBD ranks, or run a Mini-Mediator peace trip.')
    for (const a of assoc.list()) if (a.tension >= TENSION.warn) out.push(a.name + ': tension ' + round(a.tension) + ' of 100. ' + (a.tension >= TENSION.box ? 'They box you in at their ranks.' : a.tension >= TENSION.talk ? a.chair + ' wants to talk.' : 'They know your number plate.'))
    const rule = assoc.rule(at.month)
    if (rule) out.push(nameOf(assoc.side) + ' this month: ' + small(rule.name) + '. ' + rule.text + '.')
    return out
  }
  // What cannot wait, for the top of the board: the mediator, flashpoint mini-mediator, and whoever wants to talk.
  function urgent(row) {
    const out = [], here = work.here()
    if (strike()) {
      const [a, b, c] = mediator().ranks, open = assoc.mayDrive(at.day)
      out.push(row('Drive the mediator', open ? 'He talks at three ranks while everybody else sits in a hall: ' + [a, b, c].map((r) => r.at).join(', ') + '. Eight minutes, and he gets out at the first scratch.' : 'The mediator takes the train from here.',
        [['pay', money(MEDIATOR.pay)], ['', '8 min'], ['risk', 'One scratch'], ['', here === a ? 'He is here' : 'Waits at ' + a.name + ', ' + km(far(a))]], () => { if (here === a) mediate(); else work.guide(a) }, { off: !open }))
    } else {
      const f = activeFlash(), first = f && ranks.find((r) => r.id === f.rankIds[0])
      if (f && first) {
        out.push(row('Mini-mediator: ' + nameOf(f.a) + ' & ' + nameOf(f.b), 'Settle the CBD turf flashpoint before it turns into a stay-away. Five minutes, not a scratch.',
          [['pay', money(FLASHPOINT.pay)], ['', '5 min'], ['risk', 'One scratch'], ['', here === first ? 'Start here' : 'Start at ' + first.name + ', ' + km(far(first))]], () => { if (here === first) miniMediate(); else work.guide(first) }))
      }
    }
    for (const a of angry()) {
      const t = tableOf(a.id)
      out.push(row('Talk to ' + a.name, a.chair + ' eats at a grill near ' + t.rank.name + '. Pay, share the route or refuse.', [[a.tension >= TENSION.box ? 'risk' : '', 'Tension ' + round(a.tension)], ['', km(far(t))], ['', 'Take me there']], () => { h.closePanel(); toTable(a.id) }))
    }
    return out
  }
  function rows(row, again) {
    const out = [], id = ownerOf(work.here())
    // Joining is done at one of their ranks. Before that the board says what it is about.
    const other = id && id !== assoc.side ? id : null, may = other && assoc.mayJoin(other, taxi.carried), broke = h.wallet.cash < JOIN.fee
    if (other) {
      const a = ASSOCIATIONS[other], quarrel = IDS.filter((x) => x !== other && assoc.quarrel(other, x) >= 25).map(nameOf)
      out.push(row((assoc.side ? 'Go over to ' : 'Join ') + a.name, a.area + ', ' + ranks.filter((r) => ownerOf(r) === other).length + ' ranks. Those fill a fifth faster for you, and nobody there minds you.' + (quarrel.length ? ' Their quarrel with ' + quarrel.join(' and ') + ' is yours too.' : '') + (assoc.side ? ' Your standing with ' + nameOf(assoc.side) + ' is gone.' : ''),
        [['', money(JOIN.fee)], ['', money(JOIN.levy) + ' a load'], !may.ok ? ['risk', may.why] : broke && ['risk', 'Not enough money']], () => {
          if (!h.charge(JOIN.fee, a.name + ': joining', 'people')) return
          assoc.join(other)
          taxi.save()
          h.stage.play('cash', 0.5, 1)
          h.cards.honour(a.name, 'You drive for them now', 'gold', 5)
          again()
        }, { off: !may.ok || broke }))
    } else if (!assoc.side) out.push(row('Join an association', 'Five of them share the ranks. One that you drive for loads you faster and leaves you in peace. Ask at one of its ranks.', [['', money(JOIN.fee)], ['', money(JOIN.levy) + ' a load'], taxi.carried < JOIN.people && ['risk', 'From ' + JOIN.people + ' people carried']], () => {}, { off: true }))
    if (assoc.mayVote(at.month)) for (const [r, o] of Object.entries(ALL_RULES)) out.push(row('Vote: ' + small(o.name), nameOf(assoc.side) + ' decides for a month. ' + o.text + '.', [['', 'This month']], () => { assoc.vote(r, at.month); taxi.save(); again() }))
    return out
  }
  // Where he stands with the one he drives for.
  const mine = () => 'You drive for ' + nameOf(assoc.side) + ': ' + small(assoc.chairTitle) + ', ' + assoc.standing + (assoc.standing === 1 ? ' point' : ' points') + ' of standing. ' + (assoc.levy(at.month) ? money(assoc.levy(at.month)) + ' a load.' : 'No levy.') + (assoc.isChair ? ' Chair bonus +5% at home ranks.' : '') + (nextStep() ?? '')
  function pages() {
    const out = [el('h3', 'rw-sec', 'The associations')], { side } = assoc
    out.push(el('p', '', side ? mine()
      : 'You drive for nobody. A load at somebody’s rank makes them talk, and a point of tension wears off every five minutes.'))
    const box = el('div', 'tx-assocs')
    for (const id of IDS) {
      const a = ASSOCIATIONS[id], n = round(assoc.tension(id)), own = id === side, r = el('div'), bar = el('div', 'bar'), fill = el('span'), shut = ranks.filter((x) => assoc.closedFor(x, h.played) > 0 && ownerOf(x) === id), left = assoc.list().find((x) => x.id === id)?.share ?? 0
      r.style.setProperty('--of', a.colour)
      fill.style.transform = 'scaleX(' + n / 100 + ')'
      bar.append(fill)
      const state = own ? 'Yours' : shut.length ? shut[0].name + ' closed for ' + minutes(assoc.closedFor(shut[0], h.played)) : n >= TENSION.box ? 'They box you in' : n >= TENSION.talk ? 'Wants to talk' : n >= TENSION.warn ? 'They have noticed you' : left ? 'You share, ' + left + (left === 1 ? ' load' : ' loads') + ' to go' : 'Quiet'
      r.append(el('b', '', a.name), el('span', '', a.area + '  ·  ' + a.chair), el('small', n >= TENSION.talk ? 'bad' : '', own ? 'Yours' : n + ' of 100  ·  ' + state), bar)
      box.append(r)
    }
    out.push(box)
    const w = assoc.worst()
    out.push(el('p', '', 'The worst quarrel among them: ' + nameOf(w.a) + ' and ' + nameOf(w.b) + ', ' + round(w.n) + ' of 100.' + (assoc.met ? ' You have sat at ' + assoc.met + (assoc.met === 1 ? ' grill.' : ' grills.') : '')))
    return out
  }
  function nextStep() {
    const n = STANDING.find(([s]) => s > assoc.standing)
    return n ? ' ' + (n[0] - assoc.standing) + ' more for ' + small(n[1]) + '.' : null
  }

  return {
    assoc, plan, arrived, news, urgent, rows, pages, mine, mediate, miniMediate, waits, barricade, laid, build, activeFlash, flashAt,
    sworn, get strike() { return strike() }, get fare() { return at.fare }, fareAt: (r) => (strike() ? at.fare : flashAt(r) ? FLASHPOINT.surge : 1),
    get day() { return at }, get gang() { return gang }, get grill() { return grill }, get block() { return block }, get trio() { return trio },
    // A rank of theirs, for the board, the queue and the marshal.
    boost: (r) => assoc.faster(r, at.month) * (flashAt(r) ? 1.4 : 1),
    hour: (r) => (h.hour >= 21 && assoc.late(r, at.month) ? 18 : h.hour),
    hoots: (r) => HOOTS + (assoc.known && ownerOf(r) === assoc.side ? 2 : 0) + (assoc.isChair && ownerOf(r) === assoc.side ? CHAIR_UPGRADE.extraHoots : 0),
    cut: (r) => (r ? assoc.cut(r) * (assoc.isChair && ownerOf(r) === assoc.side ? assoc.chairBonus : 1) : 1),
    closed: (r) => assoc.closedFor(r, h.played),
    rule: () => assoc.rule(at.month),
    fuelCut: () => assoc.fuelCut(at.month),
    repairCut: () => assoc.repairCut(at.month),
    say(r) { const id = ownerOf(r), n = id ? round(assoc.tension(id)) : 0; return !id ? '' : (id === assoc.side ? nameOf(id) + ', yours' : nameOf(id) + (n >= 20 ? ', tension ' + n : '')) + (flashAt(r) ? ' · Flashpoint ×' + FLASHPOINT.surge : '') },
    // At a rank that is closed to him: whoever can open it again, and the next one that is not.
    refused(r) {
      const id = ownerOf(r), { chair, colour } = ASSOCIATIONS[id], next = work.nearest(16).find(({ r: x }) => x !== r && assoc.tension(ownerOf(x)) < TENSION.box)
      prompts.ask({ id: 'taxi-line', who: 'Rank marshal', colour, seconds: 25, wait: 6, text: 'Not here, driver. ' + nameOf(id) + ' has closed ' + r.name + ' to you for ' + minutes(assoc.closedFor(r, h.played)) + '.', options: [
        { label: 'Talk to ' + chair, note: km(far(tableOf(id))), side: 'heart', fn: () => { toTable(id) } },
        next && { label: 'To ' + next.r.name, note: km(next.d), side: 'hustle', fn: () => { work.guide(next.r) } },
      ].filter(Boolean) })
    },
    // The marshal asks nothing while the mediator does.
    asks() {
      if (!waits() || trio.asked) return false
      trio.asked = true
      prompts.ask({ id: 'taxi-mediator', who: 'The mediator', colour: '#ffffff', seconds: 20, text: 'Three ranks in eight minutes, and I walk at the first scratch. Can you drive like that?', options: [
        { label: 'Get in', note: money(MEDIATOR.pay), side: 'heart', fn: () => { mediate() } }, { label: 'Not today', note: '', side: 'hustle', fn: () => 'I wait here until eight, driver. The offer too.' },
      ] })
      return true
    },
    loading(l) {
      const id = ownerOf(l.rank), n = id ? assoc.tension(id) : 0
      if (strike()) tell('strike', { name: 'Rank marshal', must: true })
      if (!gang && id && id !== assoc.side && theyCome(n, random(), { first: sworn.has(id), stay: strike() })) gang = { id, load: l, state: 'due', t: 6 + 5 * random(), cars: [] }
    },
    left(l) {
      if (strike()) loads++
      const r = assoc.loaded(l.rank, { played: h.played, carried: taxi.carried, month: at.month, stay: strike(), people: l.trip.taken() })
      if (r.levy) h.charge(r.levy, nameOf(r.id) + ' levy', 'people')
      if (r.crossed.length) warn(r.id, r.crossed.at(-1), l.rank)
      else if (r.id && r.id !== assoc.side && taxi.carried >= 20 && !assoc.met && !met.has('any')) { met.add('any'); h.say(nameOf(r.id) + ' runs this rank, and they notice who loads here. Five associations share the ranks: F10, Taxi', 8, { level: 'story' }) }
      barricade(l)
    },
    // A hand taken: is there a taxi of theirs behind it?
    hailed() {
      const id = areaOf(car.x, car.z), t = h.traffic
      if (id === assoc.side || strike()) return
      for (let i = 0; i < t.n; i++) if (t.kind[i] === 3 && hypot(t.x[i] - car.x, t.z[i] - car.z) < 38) { horn(0.5); const crossed = assoc.hailed(id, { played: h.played, carried: taxi.carried }); if (crossed.length) warn(id, crossed.at(-1), work.nearest(1)[0].r); return }
    },
    // A load was driven to its end.
    finished(l) {
      if (l.kind === 'mediator') return settled()
      if (l.kind === 'mini-mediator') return settledFlash()
      if (!l.rank) return
      if (assoc.cut(l.rank) < 1) { const n = assoc.shared(l.rank); if (!n) h.say(nameOf(ownerOf(l.rank)) + ' has had its share. Your loads there are yours again', 6) }
      const title = ownerOf(l.rank) === assoc.side && assoc.side ? assoc.earn(1) : null
      if (title) h.cards.honour(title, nameOf(assoc.side), 'mint', 5)
    },
    // The strip while people get in: who is watching.
    text(l) {
      const id = ownerOf(l.rank), n = id && id !== assoc.side ? assoc.tension(id) : 0
      if (gang?.state === 'coming') return { text: nameOf(gang.id) + ' is coming. Drive!', tone: 'red' }
      if (gang?.state === 'boxed') return { text: 'Boxed in', tone: 'red' }
      return n > 20 && l.trip.taken() < 6 ? { text: nameOf(id) + '  ·  tension ' + round(n), tone: n >= TENSION.talk ? 'red' : 'gold', bar: n / 100 } : null
    },
    get busy() { return gang?.state === 'boxed' },
    // Standing in front of a blockade: nobody in the taxi thinks that is his doing.
    get held() { return !!block?.stand },
    spots: () => [grill?.spot, ...(block?.spots ?? [])].filter(Boolean),
    marks() {
      const out = []
      if (block && block.state !== 'past') out.push({ x: block.x, z: block.z, colour: RED, r: 6, edge: true })
      for (const { id, colour } of angry()) if (tables.has(id)) { const t = tableOf(id); out.push({ x: t.x, z: t.z, colour, r: 5, edge: h.gps?.name === tableName(id) }) }
      return out
    },
    frame(dt) {
      if ((lookIn -= dt) <= 0) { lookIn = 1; look(); if (strike()) quiet() }
      if (strike()) seen += dt
      if ((grillIn -= dt) <= 0) { grillIn = 0.6; table() }
      if (grill) sit()
      if (gang) boxing(dt)
      if (block) blockade(dt)
      const l = work.load()
      if ((l?.kind === 'mediator' || l?.kind === 'mini-mediator') && l.trip) l.clock += dt
    },
    landed() { gone(); fresh = true; lookIn = 0; if (block) { for (const a of block.cars) a.remove(); block.cars = []; block.spots = [] } if (grill) { grill = null; view.grill(null); prompts.close('taxi-meeting') } },
    dispose() { gone(); unblock() },
  }
}
