// The business on the road (empire.js keeps its money, empireStreet.js its rules): the six fronts as places he stops at,
// the supply runs, the raids he drives to, the bag that is followed, the people and the texts. empirePages.js draws the
// office (F4) and the panel at a front.
import { PLACES, COLLECT, LOADS, SUPPLY, SNAGS, RAID, CHOICES, ASKS, askCost, createLoad, supplyTime, nameOf, firstOf, nearestFront, sellFor } from './empireStreet.js'
import { createFrontYards } from './frontyards.js'
import { raider, patrol, across } from './empireFoes.js'
import { createEmpirePages } from './empirePages.js'
import { createInbox } from './inbox.js'
import { lead, metres, kerb } from './jobkit.js'

const { abs, hypot, sin, cos, max, min, ceil, round, floor, PI } = Math
const GOLD = '#ffce38', SALE = '#8d9aa8', RED = '#ff4a3a'
const HOME = { plates: 'copper', spaza: 'copper', chopshop: 'line', tavern: 'line', towfleet: 'ghost', vault: 'silk' } // who comes where no network holds the suburb
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many)

export function createEmpireLife(h) {
  const { empire, car, money, say } = h, rules = empire.rules
  if (!rules) return null
  const yards = createFrontYards({ scene: h.scene, ground: h.ground })
  const unlend = h.barriers?.lend?.(yards.blocks)
  // One queue for everybody who texts him (inbox.js): the networks and the crews use it too.
  const inbox = createInbox({ now: () => h.now, calm: () => h.quiet() && !h.online?.active, busy: () => !!h.cases.phone?.asking,
    send: (from, text, replies, answer) => h.cases.text(from, text, replies, answer), close: (id) => h.cases.close(id) })
  let look = 0, here = null, still = 0, emptied = false, calmAt = 0, told = '', work = null, serial = 0, snap = null, bagged = null, shown = false, ask = 800 + 300 * h.random(), hello = 6, toldRaid = 0, letGo = null
  const left = [] // cars of a raid that is over: they stand there until he has driven off

  const far = (id, from = car) => hypot(PLACES[id].x - from.x, PLACES[id].z - from.z)
  const front = (id) => snap.fronts.find((f) => f.id === id)
  const fresh = () => { snap = empire.snapshot(); for (const f of snap.fronts) yards.open(f.id, f.owned); return snap }
  fresh()
  const busy = () => !!(h.job || h.bust || h.wreck > 0 || h.travelling || h.netSquad || h.mission || h.racing())
  const holder = (id) => { const p = PLACES[id], n = h.nets.turfAt(p.x, p.z)?.network; return !n || (id === 'plates' && n === 'ghost') ? HOME[id] : n } // the plates men do not raid a plates workshop
  rules.metres = (id) => far(id)
  rules.rival = (id) => { const n = holder(id); return h.nets.standing(n) >= RAID.peace ? null : { id: n, name: h.NET[n].name } }
  rules.fee = () => h.features.get('networks')?.wash() ?? 0 // a friend of Silk Purse washes cheaper
  rules.calm = () => h.quiet() && !h.mission && !inbox.waiting && !empire.carrying() && h.played > 240

  // ---- driving to a front ---------------------------------------------------------------------------------------------
  const guide = (id) => { h.closePanel(); h.setGps(front(id).name, PLACES[id].x, PLACES[id].z); say('Sat-nav  ·  ' + front(id).name + ', ' + metres(far(id)), 4) }
  // By trailer, to a street some way before it when he has something to drive to.
  async function bring(id, before = 0) {
    const p = PLACES[id], d = max(1, far(id)), k = before / d
    return h.trailer(front(id).name, p.x + (car.x - p.x) * k, p.z + (car.z - p.z) * k, before ? undefined : ((p.h * 180) / PI))
  }

  // ---- a supply run ------------------------------------------------------------------------------------------------------
  const begin = (w, def) => { work = w; h.closePanel(); h.begin({ kind: 'front', from: 'empire', limit: 1e6, pay: 0, run: (dt, job) => (work === w ? w.run(dt, job) : null), ...def }) }
  const next = (job, stop) => { job.stops.push(stop); job.step++; h.routeToStop() }
  const spotNear = (x, z) => kerb(h, x, z, { out: -1.3, kinds: [3, 7], blocked: true, reach: 120, length: 20 })
  // Where he has to stop at the end of the way, once its streets are here: at a kerb, or where the way ends.
  function halt(job, near) {
    const [, x, z] = job.stops[job.step]
    const d = hypot(x - car.x, z - car.z)
    return job.routing || d > near ? null : spotNear(x, z) ?? (d < 40 ? { x, z, h: car.h } : null)
  }
  // Where a load can be fetched: a drive from here, and from there one to the front.
  const way = (from, to, name) => h.planLeg({ x: from.x, z: from.z }, [name, to.x, to.z]).catch(() => null)
  async function fetchFrom(id) {
    const p = PLACES[id]
    for (const d of [2600, 3400, 1800, 4400, 5600, 1200]) {
      const a = h.place(d)
      if (a && h.routable(car, a) && h.routable(a, p) && hypot(a.x - p.x, a.z - p.z) > 900 && hypot(a.x - car.x, a.z - car.z) > 700 && (await Promise.all([way(car, a, ''), way(a, p, '')])).every(Boolean)) return a
    }
    return null
  }
  // Why no run can start now, or ''.
  function supplyStop(id) {
    const f = front(id)
    if (f.supplyActive) return 'A run is on its way'
    if (f.boostLeft > 0) return 'The shelves are full for ' + ceil(f.boostLeft / 60) + ' min'
    if (f.raid) return 'Not during a raid'
    if (h.job || h.mission) return 'Finish this job first'
    if (h.chase.heat > 0 || h.netSquad) return 'Lose them first'
    if (far(id) > 9000) return 'Drive nearer first: it is ' + metres(far(id)) + ' away'
    return ''
  }
  let looking = false
  async function supply(id) {
    fresh()
    const why = supplyStop(id) || (busy() ? 'Not now' : '')
    if (why) return h.sayNow(why, 3)
    if (looking) return
    looking = true
    const L = LOADS[id], a = await fetchFrom(id).finally(() => { looking = false }), f = fresh().fronts.find((x) => x.id === id)
    if (supplyStop(id) || busy()) return
    if (!a) return h.sayNow('Nobody has a load for it round here. Try from nearer the front', 4)
    if (!empire.startSupply(id).ok) return
    const p = PLACES[id], load = createLoad(L.n), place = L.from + ' in ' + (h.suburbAt(a.x, a.z)?.[0] ?? a.name), w = { kind: 'supply', id, t: 0, at: null, phase: 'fetch', hurt: car.damage, clock: supplyTime(hypot(a.x - car.x, a.z - car.z)) }
    const snag = L.snag !== 'glass' && h.random() < SUPPLY[L.snag] ? L.snag : null
    w.run = (dt, job) => {
      w.clock -= dt
      if (w.phase === 'fetch') {
        if (!w.at) w.at = halt(job, 220)
        const go = lead(h, job, 12, w.at), there = go.d < 15 && car.speed < 1.2
        w.t = there ? w.t + dt : 0
        if (w.t < SUPPLY.load) return { text: there ? 'They are loading' : place, meta: there ? 'Stand still' : go.text, left: w.clock, progress: there ? w.t / SUPPLY.load : go.done }
        Object.assign(w, { phase: 'bring', t: 0, hurt: car.damage, clock: supplyTime(hypot(p.x - car.x, p.z - car.z)) })
        h.thump(0.4)
        say(L.n + ' ' + L.many + ' on board  ·  ' + SNAGS[L.snag], 6)
        next(job, [f.name, p.x, p.z])
        return { text: f.name, meta: '', left: w.clock, progress: 0 }
      }
      const go = lead(h, job, 12, p), lost = load.bump(car.damage - w.hurt)
      w.hurt = car.damage
      if (lost) say(load.left ? plural(lost, L.one, L.many) + ' gone  ·  ' + load.left + ' left' : 'The last ' + L.one + ' is in the road', 3, { key: 'load' })
      if (!load.left) return void h.end(false, 'Nothing left to deliver')
      if (snag && !w.met && !job.routing && go.done > 0.3 && go.d > 350) {
        w.met = true
        if (snag === 'patrol') { h.chase.raise(1, 1); say('That patrol wants to see what is in the back. Lose it before you deliver', 6) }
        else { h.hunters.jammed = h.hunters.blind = 0; job.hunt = 2; h.hunters.raise(2); say(h.NET[holder(id)].name + ' want this load. Keep moving: they stop when it is inside', 6) }
      }
      const hot = h.chase.heat > 0, there = go.d < COLLECT.reach && car.speed < 1.2
      if (there && hot && !w.shut) { w.shut = true; say('The door stays down with KSS behind you', 4) }
      if (!hot) w.shut = false
      w.t = there && !hot ? w.t + dt : 0
      if (w.t >= SUPPLY.load) {
        const r = empire.completeSupply(id, { share: load.share })
        w.done = true
        job.head = 'Delivered'
        job.rows = [['Into the till', money(r.bonus)], ['Takings doubled for', round(r.boostLeft / 60) + ' min'], ['Load', load.left + ' of ' + L.n]]
        milestones(r.events)
        return void h.end(true)
      }
      return { text: hot && go.d < 300 ? 'Lose KSS first' : there ? 'They are unloading' : f.name, meta: plural(load.left, L.one, L.many) + '  ·  ' + (there ? 'stand still' : go.text), left: w.clock, progress: there ? w.t / SUPPLY.load : go.done }
    }
    begin(w, { id: 'front-supply', name: 'Supplies for ' + f.name, stops: [[place, a.x, a.z]], text: L.does + ' for ' + f.name + '. Fetch it and bring it in one piece.' })
    say(L.does + ' for ' + f.name + '  ·  ' + place, 6)
  }

  // ---- a raid --------------------------------------------------------------------------------------------------------------
  const raidOf = (id) => front(id)?.raid ?? null
  function raidNews(n) {
    fresh()
    toldRaid = h.now
    letGo = null
    const who = n.attacker === 'KSS' ? 'KSS' : n.attackerName
    say('Raid at ' + n.name + '  ·  ' + who, 6, { level: 'alarm', key: 'raid' })
    const boss = front(n.id).people.find((p) => p.role === 'guard') ?? front(n.id).people[0]
    const price = () => money(bribe(n.id))
    inbox.put({ key: 'raid', from: boss ? nameOf(boss) : n.name, urgent: true, ttl: 60, wait: 90, ok: () => (fresh(), !!raidOf(n.id)),
      text: () => (n.attacker === 'KSS' ? 'KSS is outside ' + n.name + ' with two cars, and somebody has gone for the big hammer.' : n.attackerName + ' are outside ' + n.name + '. Three cars, and they brought tools.') + (far(n.id) < 150 ? ' You can see it from where you are.' : ' It is ' + metres(far(n.id)) + ' from you.') + ' We can keep the door shut for ' + h.clockText(raidOf(n.id)?.left ?? 0) + '.',
      replies: [
        { label: far(n.id) > 6500 ? 'Put me on a trailer. I\'m coming.' : 'I\'m on my way.', fn: () => defend(n.id) },
        { label: 'Leave it to the guards (' + round(front(n.id).odds * 100) + '% hold it).', fn: () => { say(front(n.id).staff.guard ? 'They will do what they can' : 'There are no guards there. They take what they find', 4); letGo = n.id; empire.leaveRaid(n.id) } },
        { label: 'Pay them ' + price() + '.', fn: () => pay(n.id) },
      ] })
  }
  const bribe = (id) => { const r = raidOf(id); return r ? max(0, round(r.demand * (1 - empire.perks().fineDiscount))) : 0 }
  function pay(id) {
    const r = empire.payRaidBribe(id, (n, label) => h.charge(n, label, 'bribes'))
    fresh()
    say(r.ok ? 'They remembered they had to be somewhere else  ·  ' + money(r.paid) : r.reason === 'insufficient-funds' ? 'You do not have ' + money(r.demand) : 'It is over already', 4)
    return r.ok
  }
  async function defend(id) {
    fresh()
    if (!raidOf(id)) return h.sayNow('It is over already', 3)
    if (busy()) return h.sayNow('Finish this first', 3)
    if (h.chase.heat > 0) return h.sayNow('Lose KSS first', 3)
    // Too far to drive: a trailer to a street a kilometre and a bit from there.
    if (far(id) > 6500 || !h.routable(car, PLACES[id]) || !(await way(car, PLACES[id], ''))) {
      empire.holdRaid(id)
      const there = await bring(id, 1300)
      empire.holdRaid(null)
      if (!there) return
    }
    if (raidOf(id) && !busy()) fight(id)
  }
  function fight(id) {
    const f = front(id), p = PLACES[id], r = f.raid, kss = r.attacker === 'KSS', w = { kind: 'raid', id, phase: 'go', clock: max(20, r.left), foes: [], kss, rival: r.rival ?? holder(id), hold: 0, t: 0, down: 0 }
    empire.holdRaid(id)
    inbox.drop('raid')
    const name = h.NET[w.rival].name, net = h.NET[w.rival]
    const at = (along, side) => ({ x: p.x + sin(p.h) * along + cos(p.h) * side, z: p.z - cos(p.h) * along + sin(p.h) * side })
    function arrive() {
      w.set = true
      if (kss) for (const k of [0, 1]) w.foes.push(patrol(h, { id: 'raid-' + ++serial, ...at(k ? -8.5 : 8.5, 0.6), h: p.h + across(k) }))
      else for (const k of [0, 1, 2]) w.foes.push(raider(h, { id: 'raid-' + ++serial, post: p, ...at([11, 1.5, -9][k], 1.2), h: p.h + across(k) + (k === 1 ? 0 : 0.2), name, vehicle: net.vehicle, paint: k * 2 + 1, turn: k * 2.1,
        onRam: (x, speed) => { if (x.down) { w.down++; say(w.down >= RAID.wrecks ? 'That is enough for them' : 'That one is finished  ·  ' + (RAID.wrecks - w.down) + ' more and they go', 3, { key: 'raid' }) } else say(speed > 9 ? 'They felt that' : 'Harder!', 1.6, { key: 'raid' }) } }))
    }
    function won() {
      w.over = true
      const r = empire.defendRaid(id, { won: true })
      h.job.head = 'Held'
      h.job.rows = [['Into the till', money(r.bounty)], ['Raids held in a row', String(r.raidWinStreak)]]
      milestones(r.events)
      h.end(true)
      say(kss ? 'KSS has gone home. ' + f.name + ' opens again' : name + ' go home on foot. ' + f.name + ' opens again', 5)
      if (!kss) h.netNews(h.nets.note('runner-hit', { network: w.rival }))
    }
    w.run = (dt, job) => {
      const d = far(id)
      if (!w.set && d < 300) arrive()
      if (w.phase === 'go') {
        const go = lead(h, job, RAID.ring, p)
        if ((w.clock -= dt) <= 0) return void h.end(false, 'Too late')
        if (d < RAID.ring + 14 && w.set) {
          Object.assign(w, { phase: 'fight', clock: RAID.fight })
          say(kss ? 'Give them something better to do: get close and hoot (2), or give one a push' : 'Ram two of them, or stay at the door for ' + RAID.hold + ' seconds', 7)
        }
        return { text: f.name, meta: go.text + '  ·  ' + (kss ? 'KSS' : name) + ' at the door', left: w.clock, progress: go.done }
      }
      h.beacon.visible = d > 60
      h.beacon.position.set(p.x, h.ground(p.x, p.z) + 60, p.z)
      if (w.phase === 'lose') {
        if (h.chase.heat <= 0) return void won()
        return { text: 'Now lose them', meta: 'They are not at the door now', left: null, progress: 0 }
      }
      if ((w.clock -= dt) <= 0) return void h.end(false, 'They got in')
      if (kss) {
        const near = min(...w.foes.map((x) => hypot(x.car.x - car.x, x.car.z - car.z)))
        if (w.foes.some((x) => x.actor.shoved || x.car.speed > 1.5) || (near < 9 && car.speed > 13) || (w.hoot && near < RAID.draw)) {
          w.phase = 'lose'
          h.chase.raise(RAID.stars, RAID.stars)
          for (const x of w.foes) x.after()
          say('Here they come. Lose them, and the door stays shut', 5)
        }
        w.hoot = false
        return { text: 'Draw them off', meta: near < RAID.draw ? 'Hoot (2) or give one a push' : metres(near) + '  ·  get close', left: w.clock, progress: 1 - w.clock / RAID.fight }
      }
      const close = d < RAID.ring
      w.hold = close ? w.hold + dt : max(0, w.hold - dt / 2)
      if (w.down >= RAID.wrecks || w.hold >= RAID.hold) return void won()
      return { text: close ? 'Hold the door' : 'Back to the door', meta: (RAID.cars - w.down) + ' of ' + RAID.cars + ' cars left  ·  ' + ceil(RAID.hold - w.hold) + ' s to hold', left: w.clock, progress: max(w.hold / RAID.hold, w.down / RAID.wrecks) }
    }
    begin(w, { id: 'front-raid', name: 'Raid at ' + f.name, stops: [[f.name, p.x, p.z]], text: (kss ? 'KSS is' : name + ' are') + ' at the door of ' + f.name + '.' })
  }

  // ---- a tip that has to be driven to --------------------------------------------------------------------------------------------
  function tipText(n) {
    const c = CHOICES[n.event], f = front(n.id), a = c.drive && [2200, 1600, 3000, 3800].map((d) => h.place(d)).find((q) => q && h.routable(car, q))
    if (!f?.owned || (c.drive && !a)) return
    const o = { front: f.name, cost: money(n.sum), sell: money(sellFor(n.sum)), place: a ? (h.suburbAt(a.x, a.z)?.[0] ?? a.name) + ' (' + metres(hypot(a.x - car.x, a.z - car.z)) + ')' : '' }
    const word = (x) => (typeof x === 'function' ? x(o) : x)
    const extortion = n.event === 'turf-tax' || n.event === 'tax-audit'
    const settle = (yes) => {
      const r = empire.choose(n.event, n.id, yes, { spend: (x, label) => h.charge(x, label, 'bribes') })
      if (!r.ok) {
        if (yes && extortion && r.reason !== 'invalid-event') {
          empire.choose(n.event, n.id, false)
          return say((r.cost ? 'You do not have ' + money(r.cost) + '. ' : '') + 'They will remember that', 4)
        }
        return say(r.cost ? 'You do not have ' + money(r.cost) : 'Nothing came of it', 4)
      }
      const gone = r.n < 0 ? money(-r.n) + ' of ' + f.name + ' is gone' : ''
      say(gone || (r.n ? money(r.n) + ' in the till of ' + f.name : r.cost ? 'Paid  ·  ' + money(r.cost) : n.event === 'bribe-leak' ? 'Then not' : 'They will remember that'), 4)
    }
    inbox.put({ key: 'tip', from: c.from, text: word(c.text) + (c.drive && n.event !== 'rival-hijack' ? ' ' + money(n.sum) + ' in it.' : ''), wait: 60, ttl: 60, ok: () => !c.drive || h.routable(car, a),
      replies: [{ label: word(c.yes), fn: () => (c.drive ? tip(n, a, o) : settle(true)) }, { label: word(c.no), fn: () => settle(false) }], pass: () => { if (n.event === 'rival-hijack' || extortion) settle(false) } })
  }
  function tip(n, a, o) {
    if (busy()) return h.sayNow('Too late: you are busy', 3)
    const c = CHOICES[n.event], w = { kind: 'tip', n, clock: c.drive, t: 0, at: null, foe: null }, f = front(n.id), hijack = n.event === 'rival-hijack'
    w.run = (dt, job) => {
      if ((w.clock -= dt) <= 0) return void h.end(false, hijack ? 'They have the bag' : 'Somebody else has it')
      if (!w.at) {
        w.at = halt(job, 260)
        if (w.at && hijack) w.foe = raider(h, { id: 'raid-' + ++serial, post: w.at, x: w.at.x + sin(w.at.h) * 9, z: w.at.z - cos(w.at.h) * 9, h: w.at.h + 0.5, name: h.NET[holder(n.id)].name, vehicle: 3, paint: 1, turn: 0, health: 4, onRam: (x, v) => say(x.down ? 'He has had enough' : v > 9 ? 'They felt that' : 'Harder!', 2, { key: 'raid' }) })
      }
      const go = lead(h, job, 12, w.at)
      if (hijack) {
        if (w.foe?.down) return void win()
        return { text: w.foe && go.d < 90 ? 'Ram the car that follows your driver' : 'Your driver at ' + o.place, meta: w.foe && go.d < 90 ? ceil(w.foe.health / 2) + ' good hits to go' : go.text, left: w.clock, progress: w.foe ? 1 - w.foe.health / w.foe.of : go.done }
      }
      const there = go.d < 15 && car.speed < 1.2
      w.t = there ? w.t + dt : 0
      if (w.t >= 3) return void win()
      return { text: there ? 'Get it in the car' : n.event === 'heist-tip' ? 'The bag behind ' + o.place : 'The crate at ' + o.place, meta: there ? 'Stand still' : go.text, left: w.clock, progress: there ? w.t / 3 : go.done }
      function win() {
        w.done = true
        const r = empire.choose(n.event, n.id, true, { won: true })
        job.head = hijack ? 'Saved' : 'Got it'
        job.rows = [hijack ? ['The takings of ' + f.name, 'safe'] : ['Into the till of ' + f.name, money(r.n)]]
        h.end(true)
        if (n.event === 'heist-tip') { h.chase.raise(1, 1); say('Lunch is over. Go!', 3) }
      }
    }
    begin(w, { id: 'front-tip', name: hijack ? 'A driver in trouble' : 'A tip', stops: [[o.place, a.x, a.z]], text: CHOICES[n.event].from + ': ' + (hijack ? 'the takings of ' + f.name + ' are in that car.' : money(n.sum) + ' for ' + f.name + '.') })
  }

  // ---- the people -----------------------------------------------------------------------------------------------------------------
  function short(n) {
    const cost = () => money(front(n.id).owed)
    const gone = () => { const r = empire.unpaid(n.id); fresh(); if (r.ok) h.cases.text(nameOf(r.person), 'I can\'t work for thank you. I left the keys with the others. Go well.') }
    inbox.put({ key: 'wages:' + n.id, from: n.name, text: 'It is payday, and there is ' + money(n.have) + ' in the till for ' + money(n.due) + ' of wages.', ok: () => (fresh(), front(n.id).owed > 0),
      replies: [{ label: 'I\'ll pay it: ' + money(n.due) + '.', fn: () => { const r = empire.payWages(n.id, (x, label) => h.charge(x, label, 'people')); fresh(); if (r.ok) say('Wages paid  ·  ' + money(r.cost), 3); else { say('You do not have ' + cost(), 4); gone() } } }, { label: 'There is no money. Sorry.', fn: gone }], pass: gone })
  }
  // Now and then one of them wants something of him.
  function somebodyAsks() {
    const list = fresh().fronts.filter((f) => f.owned && !f.raid).flatMap((f) => f.people.map((p) => ({ f, p })))
    if (!list.length) return
    const { f, p } = list[floor(h.random() * list.length)], a = ASKS[floor(h.random() * ASKS.length)], cost = askCost(a, f.incomePerMin)
    if (a.up.more && (p.more ?? 0) >= 2) return
    const answer = (yes) => {
      const paid = !yes || !cost || h.charge(cost, nameOf(p) + ', ' + f.name, 'people'), up = yes && paid
      if (yes && !paid) say('You do not have ' + money(cost), 3)
      if (up) { empire.changed(f.id, p.n, a.up); say(firstOf(p) + ' won\'t forget that', 3) }
      else if (h.random() < a.down.leaves * (1 - 0.3 * (p.bond ?? 0))) { empire.dismiss(f.id, p.n); h.schedule(() => h.cases.text(nameOf(p), 'Then this was my last day. The others know where everything is.'), 5000) }
      else say(firstOf(p) + ' says nothing', 3)
      fresh()
    }
    inbox.put({ key: 'ask', from: nameOf(p), text: a.says, ttl: 90, ok: () => (fresh(), front(f.id).people.some((x) => x.n === p.n)),
      replies: [{ label: a.yes + (cost ? ' (' + money(cost) + ')' : a.up.more ? ' (a quarter more pay)' : ''), fn: () => answer(true) }, { label: a.no, fn: () => answer(false) }], pass: () => answer(false) })
  }
  function milestones(events) {
    for (const e of events ?? []) if (e.type === 'achievement') say('Milestone: ' + e.name + '  ·  ' + money(e.bonus) + ' in the vault', 5, { level: 'story' })
  }

  // ---- what the ledger says ----------------------------------------------------------------------------------------------------------
  function news(n) {
    const f = n.id && PLACES[n.id] ? fresh() && front(n.id) : null
    if (n.type === 'raid') raidNews(n)
    else if (n.type === 'raid-off') say(n.attacker === 'KSS' ? 'Somebody at ' + n.name + ' had a word with a constable. No raid tonight' : n.name + ' is left in peace: you are a friend of the people of that street', 5)
    else if (n.type === 'choice') tipText(n)
    else if (n.type === 'event') say(n.name + ': ' + n.subtitle, 6)
    else if (n.type === 'achievement') milestones([n])
    else if (n.type === 'rank-up') say('In the business they call you ' + n.rank + ' now', 5, { level: 'story' })
    else if (n.type === 'supply-boost-ended') say(f.name + ' has sold what you brought. Time for another run', 4)
    else if (n.type === 'crew-supply') say((n.who ? firstOf(n.who) : 'Your drivers') + ' brought supplies to ' + n.name + '  ·  ' + money(n.bonus), 4)
    else if (n.type === 'washed') say('The wash is done  ·  ' + money(n.gross - n.fee) + ' clean', 4)
    else if (n.type === 'wages-short') short(n)
    else if (n.type === 'raid-expired') {
      inbox.drop('raid')
      if (n.outcome === 'held') say('The guards held ' + f.name + ' on their own', 5)
      else say(f.name + ' was raided  ·  ' + (n.lost ? money(n.lost) + ' taken' : 'nothing left to take'), 5)
      if (n.outcome === 'held' && n.rival) h.netNews(h.nets.note('runner-hit', { network: n.rival }))
    }
  }

  // ---- the till ------------------------------------------------------------------------------------------------------------------------
  function collected(id) {
    const r = empire.empty(id)
    if (!r.ok) return
    fresh()
    h.playToneFX?.('cash')
    milestones(r.events)
    if (!r.carried) return say(money(r.gross) + ' from ' + front(id).name + '  ·  in the vault, and nobody took a cut', 5)
    bagged = { id, t: 0, sent: h.random() >= COLLECT.odds, squad: false }
    say(money(empire.carrying().n) + ' in a bag on the seat. It is yours when you are ' + metres(COLLECT.clear) + ' from here', 6)
  }
  function lostBag(why) {
    const r = empire.bankBag(1 - COLLECT.lost)
    bagged = null
    if (r.ok) say(why + ' ' + money(r.lost) + ' of the bag. The rest is in the vault', 6)
  }
  function bagFrame(dt) {
    const bag = empire.carrying()
    if (!bag) { bagged = null; return null }
    bagged ??= { id: bag.id, t: 0, sent: true, squad: false }
    bagged.t += dt
    const d = far(bagged.id), chased = !!h.netSquad || h.chase.heat > 0
    if (!bagged.sent && bagged.t > 7 && d > 60 && !busy() && !h.chase.heat) {
      bagged.sent = true
      h.netNews([{ type: 'squad', network: holder(bagged.id), level: 2 }])
      say('They saw the bag. Lose them', 4, { level: 'alarm' })
    }
    if (d >= COLLECT.clear && !chased) {
      const r = empire.bankBag()
      bagged = null
      if (r.ok) { say(money(r.net) + ' is in the vault', 4); milestones(r.events) }
      return null
    }
    return { title: 'The bag from ' + front(bagged.id).name, text: money(bag.n), meta: chased ? 'Lose them first' : metres(max(10, COLLECT.clear - d)) + ' to go', progress: min(1, d / COLLECT.clear) }
  }

  // ---- once in a while, and every frame --------------------------------------------------------------------------------------------------
  function slow() {
    fresh()
    yards.frame(car)
    yards.night(h.night)
    inbox.frame()
    for (let i = left.length - 1; i >= 0; i--) if (left[i].gone || left[i].dist > 160 || h.now - left[i].since > 60 && left[i].dist > 60) { if (!left[i].gone) left[i].remove(); left.splice(i, 1) }
    const near = nearestFront(car.x, car.z, 40)
    here = near && near.d < COLLECT.reach ? near.id : null
    if (!here) emptied = false // once each time he comes
    // The first time past one of them he is told what it is.
    if (near && !h.job && !h.mission && !h.storage?.getItem(SEEN) && h.quiet()) { h.storage?.setItem(SEEN, '1'); say('That lock-up is for sale: a front, a business with a till and a back door. Stop there and press 4', 8, { key: 'front' }) }
    if (here && car.speed < 2 && !h.job && !h.mission) {
      const f = front(here), key = here + f.owned
      if (told !== key) { told = key; say('4  ' + (f.owned ? f.name : 'look at the lock-up  ·  ' + money(f.cost)), 4, { key: 'front' }) }
    } else if (!near) told = ''
    // Somebody who is there when it is raided needs no text.
    if (here && front(here).raid && !busy() && !h.chase.heat && h.now - toldRaid > 6 && letGo !== here && !inbox.has('raid')) fight(here)
  }
  function take(dt) {
    const f = here && front(here)
    if (!f?.owned || f.raid || h.job || h.mission || h.bust || h.chase.heat > 0 || h.netSquad || car.speed > 0.8 || f.till < 50 || emptied || h.now < calmAt) { still = 0; return null }
    if ((still += dt) >= COLLECT.hold) { still = 0; emptied = true; collected(here); return null }
    return { title: f.name, text: 'Emptying the till', meta: money(f.till), progress: still / COLLECT.hold }
  }

  const pages = createEmpirePages(h, { supply, supplyStop, defend, bribe, pay, guide, far, fresh, news, bring, busy, milestones })
  return {
    inbox, pages, open: pages.office,
    get here() { return here }, get work() { return work },
    get guarded() { return !!here && !!front(here)?.owned }, // nobody takes a car at his own door
    frame(dt) {
      if ((look -= dt) <= 0) { look = 0.25; slow() }
      if (!h.job && !h.mission) {
        if (hello > 0 && (hello -= dt) <= 0) { const a = empire.takeAway(); if (a) h.cases.text('Your bookkeeper', 'You were gone ' + round(a.hours) + (round(a.hours) === 1 ? ' hour' : ' hours') + '. The fronts went on without you: ' + money(a.n) + ' in the tills. It goes better when you are here.') }
        if ((ask -= dt) <= 0) { ask = 900 + 600 * h.random(); somebodyAsks() }
      }
      const g = bagFrame(dt) ?? take(dt)
      if (h.job) shown = false
      else if (g || shown) { h.goal(g); shown = !!g }
    },
    news,
    key(e) {
      if (e.code !== 'Digit4' || !here || h.job || h.mission || h.bust || car.speed > 3) return false
      pages.front(here)
      return true
    },
    heard(name, d) {
      if (name === 'hoot' && work?.kind === 'raid') work.hoot = true
      if (name === 'squad-caught' && empire.carrying()) lostBag(h.NET[d.network].name + ' took')
    },
    noted(name) {
      if (name === 'busted' && empire.carrying()) lostBag('KSS counted, and kept')
    },
    ended({ job, won }) {
      const w = work
      if (!w) return
      work = null
      calmAt = h.now + 6 // the card of the job first
      if (w.kind === 'supply' && !w.done) { empire.failSupply(w.id); say('The shelves stay empty at ' + front(w.id).name, 4) }
      if (w.kind === 'tip' && !w.done) empire.choose(w.n.event, w.n.id, true, { won: false })
      if (w.kind === 'raid') {
        empire.holdRaid(null)
        if (!w.over && w.phase === 'go') { empire.leaveRaid(w.id); say('It is up to the guards now', 3) }
        else if (!w.over) { const r = empire.defendRaid(w.id, { won: false }); say(front(w.id).name + ' was cleaned out  ·  ' + money(r.lost ?? 0) + ' taken', 5) }
      }
      for (const x of [...(w.foes ?? []), w.foe]) if (x && !x.actor.gone) {
        Object.assign(x.actor, { mode: 'stand', think: null, onHit: null, colour: null, siren: false, rolls: 1 })
        left.push({ get gone() { return x.actor.gone }, get dist() { return x.actor.dist }, remove: () => x.actor.remove(), since: h.now })
      }
      fresh()
    },
    people() {
      const out = []
      for (const f of snap?.fronts ?? []) if (far(f.id) < 150) out.push(yards.people(f.id, f))
      const w = work
      if (w?.kind === 'supply' && w.phase === 'fetch' && w.at) {
        const p = w.at, hd = p.h ?? 0, x = p.x - cos(hd) * 2.8, z = p.z - sin(hd) * 2.8
        out.push({ key: 'load:' + serial + w.id, kind: 'cast', n: 2, x, z, cast: [0, 1].map((i) => ({ role: 'loader', x: x + sin(hd) * (i * 1.7 - 0.8), z: z - cos(hd) * (i * 1.7 - 0.8), h: hd + PI / 2, act: i ? 8 : 0, figure: 'worker', top: 0xd98c14, legs: 0x2a3140 })) })
      }
      if (w?.kind === 'raid' && w.kss && w.set && w.phase !== 'lose') {
        const door = (along) => ({ ...yards.spot(w.id, along, 2.2), h: PLACES[w.id].h - PI / 2, figure: 'guard', top: 0x1f3557, legs: 0x1a2233 })
        out.push({ key: 'raiders:' + w.id, kind: 'cast', n: 2, ...yards.spot(w.id, 0.6, 2.2), cast: [{ role: 'raider', act: 6, ...door(1.1) }, { role: 'raider', act: 1, ...door(-0.3) }] })
      }
      return out
    },
    marks() {
      const blink = floor(h.now * 3) % 2, out = []
      for (const f of snap?.fronts ?? []) if (f.raid) out.push({ x: PLACES[f.id].x, z: PLACES[f.id].z, colour: blink ? RED : '#ffffff', r: 5, edge: true, map: false })
      return out
    },
    radar(g, { scale, reach }) { for (const f of snap?.fronts ?? []) { const p = PLACES[f.id]; if (abs(p.x - car.x) < reach && abs(p.z - car.z) < reach && !f.raid) diamond(g, p.x, p.z, 6.5 / scale, f.owned ? GOLD : SALE) } },
    map(g, { X, Y }) {
      for (const f of snap?.fronts ?? []) {
        const p = PLACES[f.id], x = X(p.x), y = Y(-p.z)
        diamond(g, x, y, f.owned ? 9 : 7, f.raid ? RED : f.owned ? GOLD : SALE)
        if (!f.owned) continue
        g.font = '700 12px Space, sans-serif'
        g.lineWidth = 3; g.strokeStyle = '#0a111b'; g.fillStyle = f.raid ? '#ff9c8c' : '#ffe9a8'
        g.strokeText(f.name, x + 12, y + 4); g.fillText(f.name, x + 12, y + 4)
      }
    },
    jobs({ tags, button }) {
      if (h.mission) return null
      return [{ tab: 'work', title: 'Your own business', rows: pages.board({ tags, button }) }]
    },
    papers: () => [{ tab: 'Empire', at: 50, body: pages.sheet }],
    dispose() {
      inbox.clear()
      if (empire.carrying()) empire.bankBag()
      for (const x of left) if (!x.gone) x.remove()
      unlend?.()
      yards.dispose()
    },
  }
}
export const SEEN = 'need-for-kassie:fronts-seen:1'
function diamond(g, x, y, r, colour) {
  g.save()
  g.translate(x, y)
  g.rotate(PI / 4)
  g.fillStyle = '#080e17'; g.fillRect(-r, -r, 2 * r, 2 * r)
  g.fillStyle = colour; g.fillRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4)
  g.restore()
}
