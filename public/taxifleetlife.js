// His own taxis in the open city: the drivers on the phone, a taxi of his own coming the other way with his name on the
// back, the drive behind it that shows what a driver is worth, the tow when one stands, and the page My taxis beside the
// taxi trade in the Papers. The rules are in taxifleet.js.
//
//   part.fleet            taxifleet.js          part.open     whether there is a page yet
//   part.beside(trade)    the page Taxi with its two tabs     part.meet(id)   puts one of them on the road near him now
import { createFleet, MOST, TAXI_PRICE, LICENCE, DRIVEN, FIRST, ALL, COSTS, SERVICE, RIDE, PERIOD, FLEET_UPGRADES, FLEET_SLOGANS, SLOGAN_PRICE, SENIOR_CHECKINS } from './taxifleet.js'
import { LADDER } from './taxi.js'
import { ownerOf, ASSOCIATIONS } from './taxiassoc.js'
import { YARDS } from './court.js'
import { createKoosTow } from './koostow.js'
import { beyond } from './jobkit.js'
import { contacts } from './missionbeats.js'

const { hypot, sin, cos, min, max, round, floor, ceil, abs } = Math
const YELLOW = '#ffce38', NEAR = 900, AGAIN = 200, BEHIND = 48 // metres from a line to meet one of them on it, seconds between two, metres behind one to learn from it
const SLOGANS = ['Boss is watching', 'Family business', 'Ask my landlord', 'Slowly we go', 'One of eight', 'Paid in cash', 'Call me boss', 'No credit']
const HELLO = ['“Boss! All good, all seats full!”', '“Sharp sharp, boss!”', '“They pay today, boss, they pay!”', '“Go home, boss. I am working.”']
const OUCH = '“That is your own taxi, boss. You are hitting your own money.”'
const FIVE = ['skill', 'honesty', 'temper']

export function createFleetLife(h) {
  if (h.mission) return null
  const { car, city, el, button, money, features } = h, work = features.get('taxi')
  if (!work) return null
  const fleet = createFleet(h.storage, { played: () => h.played, random: h.random }), tow = createKoosTow(h, Infinity), { taxi } = work
  const wallet = { spend: (n, label) => h.charge(n, label, /service|pound/i.test(label) ? 'repairs' : 'cars'), earn: (n, label) => h.pay(n, label, 'taxi') }
  const step = () => taxi.step, strike = () => work.feud.strike
  const ctx = () => ({ dispatcher: h.fame.owns('dispatcher') })
  const assocRules = () => work.feud.rule?.() ?? null
  const hqServiceCut = () => features.get('legacy')?.rules?.hq?.fleetServiceCut ?? 0
  const serviceCut = () => min(0.6, hqServiceCut() + (assocRules()?.repairCut ?? 0))
  const servicePrice = () => 10 * round((SERVICE.price * (1 - serviceCut())) / 10)

  // ---- lines --------------------------------------------------------------------------------------------------------
  // The ones he has driven himself, most often first: { id, name, from, length, trips, rank, end }.
  function lineOf(id) {
    const [from] = id.split('>'), rank = work.ranks.find((r) => r.id === from), l = rank && work.linesOf(rank).find((x) => x.id === id)
    return l ? { id, name: l.name, from: rank.at, length: l.length, trips: taxi.routes[id]?.[0] ?? 0, rank, end: l } : null
  }
  const lines = () => Object.keys(taxi.routes).map(lineOf).filter(Boolean).sort((a, b) => b.trips - a.trips)
  const route = (l) => (l.from ? l.from + '  →  ' : '') + l.name

  // ---- the phone ------------------------------------------------------------------------------------------------------
  let texted = null
  function ring(e) {
    if (texted) h.cases.close?.(texted)
    texted = h.cases.text(e.driver, e.text, fleet.options(ctx()).map((o, i) => ({ o, i })).filter(({ o }) => o.can !== false).map(({ o, i }) => ({ id: String(i), text: o.label + (o.cost ? '  ·  ' + money(o.cost) : '') })), (i) => { texted = null; answer(+i, e) })
  }
  function answer(i, was = null) {
    const e = fleet.event, o = fleet.options(ctx())[i]
    if (!e || !o || o.can === false || (was && (was.kind !== e.kind || was.taxi.id !== e.taxi.id))) { h.say('That has sorted itself out', 3); return false }
    if (e.kind === 'breakdown' && i === 1 && (h.job || h.travelling || h.chase.heat > 0 || h.borrowed)) { h.say('Not now: finish what you are busy with', 4); return false }
    if (e.kind === 'breakdown' && i === 1 && !towIt(e)) { h.say('No street near enough. Send the mechanic', 4); return false }
    if (o.cost && !h.charge(o.cost, (e.kind === 'breakdown' ? 'Mechanic for ' : e.kind === 'pound' ? 'The pound, ' : 'For ') + e.driver, e.kind === 'breakdown' ? 'repairs' : e.kind === 'pound' || e.kind === 'shakedown' ? 'fines' : 'people')) { h.say('Need ' + money(o.cost) + ' for that', 3); return false }
    const r = fleet.answer(i, ctx())
    if (r.pay) h.pay(r.pay, (e.kind === 'charter' ? 'Fleet charter, ' : 'Under the mat, ') + e.driver, 'taxi')
    if (r.tension) { const l = lineOf(e.taxi.line.id), id = l && ownerOf(l.rank); if (id) work.feud.assoc.raise(id, r.tension, { rank: l.rank, played: h.played }) }
    if (!r.tow) h.say(e.driver + ': “' + r.said + '”', 5)
    if (r.left) h.deeds.add('driver-gone')
    h.deeds.add('fleet-call')
    return true
  }
  function towIt(e) {
    const at = beyond(h, 400, 1300, { out: -0.7, kinds: [3, 6] }), end = at && h.place(900 + h.random() * 1400)
    if (!at || !end || !h.routable({ x: car.x, z: car.z }, at) || !h.routable(at, end)) return false
    const metres = hypot(end.x - at.x, end.z - at.z) * 1.3, id = e.taxi.id
    return tow.fetch({ key: 'fleet-tow', name: 'Your own taxi', at, end, vehicle: 0, what: 'Vaya 16', who: e.driver, metres, pay: 400, look: () => dressed(e.taxi),
      contact: { name: e.driver, colour: YELLOW, open: ['We are all here on the kerb, boss. Two of them have gone to fetch a cold drink.'], half: ['She rolls nicely, boss. Better than with the engine.'], late: ['The gogo in the front says she has a clinic at two, boss.'], hurt: ['I felt that. The gogo felt that.'], seen: ['Boss. Behind us. Blue.'], won: ['She will run tomorrow. The people clubbed together for you.'], lost: ['It is all right, boss. My cousin has a rope.'] },
      done: (won) => { if (won) { fleet.towed(id); h.deeds.add('fleet-towed') } } })
  }

  // ---- one of them on the road --------------------------------------------------------------------------------------------
  let out = null, busy = false, wait = 12, blink = 0, follow = 0, spotFollow = 0, poundCut = 0
  const met = new Map()
  function dressed(t) {
    const u = t.upgrades ?? {}
    const build = { ...h.stock, vehicle: 0, paint: 7, glow: 0, ...(u.durability >= 1 && { roof: 1 }), ...(u.durability >= 2 && { front: 2 }), ...(u.sound >= 2 && { rims: 2 }), ...(u.seats >= 2 && { tint: 1 }) }
    const m = h.buildCar(build, { detail: h.low ? 0 : 1 }), l = lineOf(t.line.id), id = l && ownerOf(l.rank)
    const slogan = u.slogan || SLOGANS[(t.id - 1) % SLOGANS.length]
    m.userData.signs?.({ front: 'MASEKO', rear: t.line.name.toUpperCase().slice(0, 14), slogan: slogan.toUpperCase(), ...(id && { name: ASSOCIATIONS[id].name, colour: ASSOCIATIONS[id].colour }) })
    return m
  }
  // How far he is from the line, as the crow flies.
  function off(l) {
    const dx = l.end.x - l.rank.x, dz = l.end.z - l.rank.z, t = max(0, min(1, ((car.x - l.rank.x) * dx + (car.z - l.rank.z) * dz) / (dx * dx + dz * dz || 1)))
    return hypot(car.x - l.rank.x - dx * t, car.z - l.rank.z - dz * t)
  }
  async function meet(id = null) {
    const all = fleet.taxis.filter((t) => t.driver && !t.off && (id === null || t.id === id)).map((t) => ({ t, l: lineOf(t.line.id) })).filter(({ t, l }) => l && (id !== null || (off(l) < NEAR && h.now - (met.get(t.id) ?? -1e9) > AGAIN)))
    const pick = all[floor(h.random() * all.length)]
    if (!pick || busy || out) return false
    // Coming towards him from up the road, or ahead of him the same way: whichever end of the line is further off.
    const { t, l } = pick, a = car.h + (h.random() - 0.5) * 0.7, far = 230 + 110 * h.random(), r = city.nearestRoad(car.x + sin(a) * far, car.z - cos(a) * far, 110, (e) => !e.dead && e.kind >= 1 && e.kind <= 6 && !e.lift && !(e.flags & (h.F.link | h.F.bridge | h.F.tunnel)) && e.len > 50)
    if (!r || hypot(r.x - car.x, r.z - car.z) < 130) return false
    const ends = [{ name: l.name, x: l.end.x, z: l.end.z }, { name: l.from, x: l.rank.x, z: l.rank.z }].sort((p, q) => hypot(q.x - r.x, q.z - r.z) - hypot(p.x - r.x, p.z - r.z))
    busy = true
    const line = await h.actors.line({ x: r.x, z: r.z }, ends[0])
    busy = false
    if (!line || line.len < 250 || h.travelling || !h.running || out) return false
    const actor = h.actors.add({ id: 'own-taxi', name: t.driver.name, vehicle: 0, build: { ...h.stock, vehicle: 0, paint: 7, glow: 0 }, x: r.x, z: r.z, h: r.h, speed: 9, colour: YELLOW, look: () => dressed(t), onHit: () => { h.say(t.driver.name + ': ' + OUCH, 4, { key: 'own-hit' }) } })
    actor.follow(line, { off: -1.7, pace: 0.62, corner: 0.7, passes: true })
    out = { actor, id: t.id, name: t.driver.name, at: h.now, told: false, known: t.known, seen: 0 }
    met.set(t.id, h.now)
    h.deeds.add('own-taxi-seen')
    return true
  }
  function gone() { out?.actor.remove(); out = null; follow = 0 }
  function road(dt) {
    if (!out) {
      if ((wait -= dt) > 0) return
      wait = 5
      if (fleet.taxis.length && !h.job?.race && !h.travelling && h.chase.heat < 2 && !strike()) meet().catch(() => {})
      return
    }
    const { actor } = out, d = actor.dist
    if (actor.gone) { out = null; return }
    if (d > 560 || (actor.arrived && d > 90) || h.now - out.at > 420) { met.set(out.id, h.now); return gone() }
    if (actor.arrived) { actor.mode = 'stand'; actor.hazard = true }
    if (blink > 0 && (blink -= dt) <= 0) actor.hazard = false
    if (d < 75 && !out.told) { out.told = true; h.say(out.known ? out.name + ' in number ' + number(out.id) : out.name + ' in number ' + number(out.id) + '. Stay behind for a minute, and you know the driver', 5) }
    // Behind him, near enough to see the brake lights.
    const c = actor.car, dx = c.x - car.x, dz = c.z - car.z, ahead = dx * sin(c.h) - dz * cos(c.h)
    if (!out.known && d < BEHIND && ahead > 3 && car.speed > 2) {
      const was = follow
      follow += dt
      if (floor(was / 20) !== floor(follow / 20) && follow < RIDE - 5) h.say(['Stops for everybody who puts up a hand', 'Counts the change twice', 'Has not looked in the mirror once'][min(2, floor(follow / 20) - 1)], 3, { key: 'behind' })
      if (fleet.ride(out.id, dt)) {
        out.known = true
        const t = fleet.get(out.id)
        h.deeds.add('driver-known')
        h.cue('new-best')
        h.showCallout(out.name, FIVE.map((k, i) => k + ' ' + t.driver.shown[i]).join('  ·  '), 'mint', 4)
      }
    } else if (out.known && d < BEHIND && ahead > 3 && car.speed > 2) {
      // Ride-Along Spot Check: trail a known dishonest driver for 15s to catch skimming live.
      const t = fleet.get(out.id)
      if (t?.driver && t.driver.honesty <= 3) {
        spotFollow += dt
        if (spotFollow >= 15) {
          spotFollow = 0
          const caught = fleet.spotCheck(out.id, h.played)
          if (caught) {
            h.pay(caught.recovered, 'Spot check recovery, ' + caught.driver, 'taxi')
            h.showCallout('Skim caught!', caught.driver + '  ·  ' + money(caught.recovered) + ' recovered', 'gold', 4)
            h.prompts?.ask?.({
              id: 'fleet-skim', who: caught.driver, colour: YELLOW, seconds: 15,
              text: 'You caught ' + caught.driver + ' skimming ' + money(caught.recovered) + ' on the route. What now?',
              options: [
                { label: 'Warn & straighten out', note: 'Honesty +1', side: 'hustle', fn: () => { fleet.resolveSkim(out.id, 'warn'); return '“It won’t happen again, boss.”' } },
                { label: 'Fire on the spot', note: 'Keys back', side: 'chaos', fn: () => { fleet.resolveSkim(out.id, 'fire'); gone(); return 'Keys left on the dash.' } },
                { label: 'Let it slide', note: 'Loyalty +1', side: 'heart', fn: () => { fleet.resolveSkim(out.id, 'forgive'); return '“Thank you, boss. I owe you.”' } },
              ],
            })
          }
        }
      }
    }
  }
  // ---- physical KSS Pound rescue for impounded fleet taxis --------------------------------------------------------------
  function nearestYard() {
    if (!h.proj?.world || !YARDS?.length) return null
    let best = null, near = Infinity
    for (const y of YARDS) {
      const [x, z] = h.proj.world(y.at[0], y.at[1]), d = hypot(x - car.x, z - car.z)
      if (d < near) { near = d; best = { ...y, x, z, d } }
    }
    return best
  }
  function guidePound() {
    const y = nearestYard()
    if (!y) return h.say('No KSS pound on the map right now', 3)
    h.closePanel?.()
    h.setGps?.(y.name + ' (Fleet rescue)', y.x, y.z)
    h.say('Drive to ' + y.name + ' and hold handbrake at the gate to rescue your fleet taxi', 6)
  }
  function rescueAtPound(id = null) {
    const held = fleet.impounded(), t = id ? held.find((x) => x.id === id) : held[0]
    if (!t || !fleet.rescued(t.id)) return false
    const blue = !!features.get('kss')?.side?.joined
    h.deeds.add('fleet-pound-rescue')
    h.showCallout('Fleet taxi rescued', 'Number ' + t.number + ' is back on ' + t.line.name, 'gold', 4)
    if (!blue) { h.raiseChase?.(3, 4); h.say('Gate cut! Lose KSS — number ' + t.number + ' is back on the road', 5, { level: 'alarm' }) }
    else h.say('Blue-side release signed: number ' + t.number + ' rolled straight out of the pound', 5)
    return true
  }
  function poundFrame(dt) {
    const held = fleet.impounded()
    if (!held.length || h.job || h.bust || h.chase.heat > 0) { poundCut = 0; return }
    const y = nearestYard()
    if (!y || y.d > 22 || car.speed > 1) { poundCut = 0; return }
    if (h.hand) {
      poundCut += dt
      h.goal?.({ title: 'Fleet pound rescue', text: 'Releasing number ' + held[0].number, meta: 'Hold handbrake at the gate', progress: min(1, poundCut / 5) })
      if (poundCut >= 5) { poundCut = 0; h.goal?.(null); rescueAtPound(held[0].id) }
    } else if (poundCut > 0) { poundCut = 0; h.goal?.(null) }
  }
  const number = (id) => fleet.get(id)?.number ?? ''

  // ---- the rounds of a second ----------------------------------------------------------------------------------------------
  let sec = 0, told = step() >= FIRST
  function second() {
    const now = step()
    if (now >= FIRST && !told) { told = true; h.cases.text(contacts.marshal.name, 'A Route captain need not drive every load. Buy a Vaya, find a driver, and the money comes to you. Look in the Papers, under Taxi.') }
    if (strike()) return
    for (const n of fleet.tick(1, { hour: h.hour, rules: assocRules(), serviceCut: hqServiceCut() })) {
      if (n.type === 'checkin') {
        h.deeds.add('check-in')
        if (n.amount > 0) h.pay(n.amount, 'Check-in, ' + n.rows.length + (n.rows.length === 1 ? ' taxi' : ' taxis'), 'taxi')
        if (n.service) h.say('A service for your fleet: ' + money(n.service) + ' off the check-in', 4)
      } else if (n.type === 'event') ring(n.event)
      else if (n.type === 'senior') h.showCallout('Senior driver', n.driver + '  ·  +15% check-ins & fewer breakdowns', 'gold', 4)
      else if (n.type === 'back') h.say(n.driver + ' is back on the road', 4)
      else if (n.type === 'away') { h.pay(n.amount, 'Your taxis, while you were away', 'taxi'); h.say('Your taxis drove on while you were away: ' + money(n.amount), 6) }
    }
    if (out && !fleet.get(out.id)?.driver) gone()
  }

  // ---- the page My taxis -----------------------------------------------------------------------------------------------------
  let tab = 'trade', pick = null // pick: { what: 'buy' | 'hire' | 'line', id }
  const again = () => features.get('papers').open('Taxi')
  const go = (p) => () => { pick = p; again() }
  const sec_ = (t) => el('h3', 'rw-sec', t), note = (t, cls = '') => el('p', cls, t)
  const dots = (n) => { const s = el('span', 'fl-dots'); for (let i = 0; i < 5; i++) s.append(el('u', i < n ? 'on' : '')); s.setAttribute('role', 'img'); s.setAttribute('aria-label', n + ' of 5'); return s }
  const cards = (...list) => { const d = el('div', 'pr-cards'); d.append(...list); return d }
  function card(title, text, right, fn, { off: shut = false, on = false } = {}) { const b = button('', fn, 'pr-card' + (on ? ' on' : '')); b.disabled = shut; b.append(el('strong', '', title), el('b', '', right), el('small', '', text)); return b }
  function person(d, seen) { const p = el('div', 'fl-who'); FIVE.forEach((k, i) => p.append(el('small', '', k[0].toUpperCase() + k.slice(1)), dots(d[i]))); p.append(el('small', 'fl-said', seen ? 'Seen for yourself' : 'In their own words')); return p }
  function taxiCard(t) {
    const box = el('div', 'fl-taxi' + (t.off ? ' off' : '')), head = el('div', 'fl-head'), acts = el('div', 'fl-acts'), l = lineOf(t.line.id)
    const act = (text, fn, shut = false) => { const b = button(text, fn); b.disabled = shut; acts.append(b) }
    const badge = t.driver?.senior ? '  ★ Senior (+15%)' : t.driver ? '  ·  ' + (t.driver.cleanRuns ?? 0) + '/' + SENIOR_CHECKINS + ' clean' : ''
    head.append(el('b', '', t.number), el('strong', '', (t.driver?.name ?? 'Nobody drives it') + badge), el('small', '', route(l ?? t.line) + (t.second ? '  ·  second on the line' : '')))
    box.append(head)
    if (t.driver) box.append(person(t.driver.shown, t.known))
    const u = t.upgrades ?? {}
    const upBits = [u.sound && 'Sound Lv' + u.sound, u.seats && 'Seats Lv' + u.seats, u.durability && 'Service Lv' + u.durability, u.slogan && '“' + u.slogan + '”'].filter(Boolean)
    if (upBits.length) box.append(el('small', 'fl-state', 'Upgrades: ' + upBits.join('  ·  ')))
    const worn = el('div', 'go-bar'), bar = el('i'), state = max(0, 1 - t.worn / SERVICE.every)
    bar.style.width = max(2, round(state * 100)) + '%'
    worn.append(bar)
    box.append(el('small', 'fl-state', t.off ? { breakdown: 'Standing at the side of the road', pound: 'In the pound until paid or rescued', day: 'Gone home for today' }[t.off.kind] : !t.driver ? 'Waiting at the rank for a driver' : t.tired ? 'Badly wants a service' : 'Brought in ' + money(t.earned) + ' so far'), worn)
    if (t.off?.kind === 'pound') {
      act('Pay pound  ·  ' + money(COSTS.pound), () => { if (!fleet.fetch(t.id, wallet)) h.say('Need ' + money(COSTS.pound) + ' for that', 3); again() }, h.wallet.cash < COSTS.pound)
      act('Rescue at Pound', () => guidePound())
    }
    if (!t.driver) act('Find a driver', go({ what: 'hire', id: t.id }))
    else act('Let go', () => { const name = fleet.dismiss(t.id); h.say(name + ' leaves the keys at the rank', 3); again() }, !!t.off)
    act('Upgrade', go({ what: 'upgrade', id: t.id }), t.off?.kind === 'pound')
    act('Another line', go({ what: 'line', id: t.id }))
    const sp = servicePrice()
    if (!fleet.auto && t.worn > 600) act('Service  ·  ' + money(sp), () => { if (!fleet.service(t.id, wallet, { cut: serviceCut() })) h.say('Need ' + money(sp) + ' for that', 3); again() }, h.wallet.cash < sp)
    act('Sell it', go({ what: 'sell', id: t.id }), t.off?.kind === 'pound')
    box.append(acts)
    return box
  }
  function choose() {
    const back = button('Back to my taxis', go(null)), foot = el('div', 'rw-actions'), out_ = []
    foot.append(back)
    const t = pick.id ? fleet.get(pick.id) : null
    if (pick.what === 'hire') {
      out_.push(sec_('Who drives number ' + t.number + '?'), note('Three people a day ask at the rank. What they tell you is what they think of themselves; drive behind one for a minute and you know.'))
      const list = el('div', 'fl-fleet')
      fleet.applicants(h.day).forEach((d, i) => {
        const box = el('div', 'fl-taxi'), head = el('div', 'fl-head'), acts = el('div', 'fl-acts')
        head.append(el('strong', '', d.name), el('small', '', '“' + d.word + '”'))
        acts.append(button('Hand over the keys', () => { const name = fleet.hire(t.id, h.day, i); if (name) { h.deeds.add('driver-hired'); h.say(name + ' drives number ' + t.number + ' now', 4) } pick = null; again() }, 'rw-main'))
        box.append(head, person(d.says, false), acts)
        list.append(box)
      })
      out_.push(list)
    } else if (pick.what === 'upgrade') {
      out_.push(sec_('Upgrade number ' + t.number), note('Fit Signwriter sound, seats, slogans and heavy-duty mechanical service tiers. Reflected on the road when you pass your taxi.'))
      const upCards = []
      for (const [kind, label] of [['sound', 'Signwriter sound'], ['seats', 'Comfort seats'], ['durability', 'Mechanical durability']]) {
        const next = fleet.nextUpgrade(t.id, kind), lvl = t.upgrades?.[kind] ?? 0, total = FLEET_UPGRADES[kind].length
        upCards.push(card(label + ' (' + lvl + '/' + total + ')', next ? next.name + (next.bonus ? '  ·  +' + round(next.bonus * 100) + '% check-in' : '  ·  fewer breakdowns & slower wear') : 'Maxed out', next ? money(next.price) : 'Done', () => {
          const r = fleet.upgrade(t.id, kind, wallet)
          if (!r.ok) h.say(r.reason === 'cash' ? 'Need ' + money(r.price) + ' for that' : 'Already maxed', 3)
          else { h.stage?.play?.('cash', 0.5, 1); h.say('Fitted ' + r.item.name + ' on number ' + t.number, 4) }
          again()
        }, { off: !next || h.wallet.cash < next.price }))
      }
      const nextSlogan = FLEET_SLOGANS[(FLEET_SLOGANS.indexOf(t.upgrades?.slogan) + 1) % FLEET_SLOGANS.length]
      upCards.push(card('Fleet slogan', 'Now: ' + (t.upgrades?.slogan || 'Default') + '  ·  Next: “' + nextSlogan + '” (+2% check-in)', money(SLOGAN_PRICE), () => {
        const r = fleet.paintSlogan(t.id, nextSlogan, wallet)
        if (!r.ok) h.say('Need ' + money(SLOGAN_PRICE) + ' for that', 3)
        else h.say('Painted “' + r.slogan + '” on number ' + t.number, 4)
        again()
      }, { off: h.wallet.cash < SLOGAN_PRICE }))
      out_.push(cards(...upCards))
    } else if (pick.what === 'sell') {
      out_.push(sec_('Sell number ' + t.number + '?'), note('Somebody gives you about half of what it cost, and ' + (t.driver ? t.driver.name + ' looks for another boss.' : 'the space at the rank is free again.')))
      foot.prepend(button('Sell it', () => { const n = fleet.sell(t.id, wallet); if (n) h.say('Sold for ' + money(n), 3); pick = null; again() }, 'rw-main'))
    } else {
      out_.push(sec_(t ? 'Which line for number ' + t.number + '?' : 'Which line does it drive?'), note('Only lines you know: ' + DRIVEN + ' trips of your own first. The long ones bring more. A second taxi on the same line brings four fifths.'))
      const all = lines()
      out_.push(all.length ? cards(...all.slice(0, 14).map((l) => { const no = l.id === t?.line.id ? 'It drives this one' : fleet.lineOk(l); return card(route(l), l.length[0].toUpperCase() + l.length.slice(1) + '  ·  ' + l.trips + (l.trips === 1 ? ' trip' : ' trips') + (no ? '  ·  ' + no : ''), no ? '' : t ? 'Send it' : money(TAXI_PRICE), () => {
        if (t) { const why = fleet.move(t.id, l); if (why) return h.say(why, 3); pick = null } else {
          const r = fleet.buy(step(), wallet, l)
          if (!r.ok) return h.say(r.reason === 'cash' ? 'Need ' + money(TAXI_PRICE) + ' for that' : r.why ?? 'Not yet', 3)
          h.deeds.add('fleet-taxi')
          h.playToneFX('level')
          h.showCallout('Number ' + r.taxi.number, 'A taxi of your own, on the line to ' + l.name, 'gold', 3.5)
          pick = { what: 'hire', id: r.taxi.id }
        }
        again()
      }, { off: !!no || (!t && h.wallet.cash < TAXI_PRICE) }) })) : note('You have not driven a line yet. Stop at a rank in the Vaya 16.', 'rw-none'))
    }
    return [...out_, foot]
  }
  function mine() {
    if (pick && pick.what !== 'buy' && !fleet.get(pick.id)) pick = null
    if (pick) return choose()
    const all = fleet.taxis, may = fleet.may(step()), chips = el('div', 'rw-status'), e = fleet.event, out_ = [], left = fleet.left
    chips.append(h.chip('Taxis', all.length + ' of ' + (may || MOST)), h.chip('Brings in', all.some((t) => t.driver && !t.off) ? 'about ' + money(10 * round(fleet.rate(h.hour))) + ' in 10 min' : 'Nothing yet'), h.chip('Next check-in', all.length ? ceil(left / 60) + ' min' : '—'), h.chip('Brought in', money(fleet.earned)))
    out_.push(chips)
    if (strike()) out_.push(note('A stay-away: nobody drives today, yours neither.', 'rw-owing'))
    if (e) out_.push(sec_(e.driver + ' is on the phone'), note('“' + e.text + '”'), cards(...fleet.options(ctx()).map((o, i) => card(o.label, o.can === false ? 'You would need the dispatcher’s number' : e.kind === 'breakdown' && i ? 'With a rope, and slowly' : '', o.cost ? money(o.cost) : '', () => { if (answer(i) && !h.job) again() }, { off: o.can === false || (o.cost ?? 0) > h.wallet.cash }))))
    if (all.length) { const list = el('div', 'fl-fleet'); list.append(...all.map(taxiCard)); out_.push(sec_('On the road'), list) }
    if (all.length < may && (!all.length || fleet.permitted)) out_.push(cards(card(all.length ? 'Another Vaya 16' : 'A Vaya 16 of your own', 'With somebody else at the wheel. Fuel and tyres take 12 of every hundred it brings. What the driver keeps back is a question of honesty.', money(TAXI_PRICE), go({ what: 'buy' }), { off: h.wallet.cash < TAXI_PRICE })))
    if (!fleet.permitted) out_.push(step() >= ALL ? cards(card('Operating licence', 'A stamp, a photograph and a queue. With it you may have eight.', money(LICENCE), () => { if (fleet.permit(step(), wallet).ok) { h.deeds.add('fleet-licence'); h.say('Licensed for eight taxis', 4) } else h.say('Need ' + money(LICENCE) + ' for that', 3); again() }, { off: h.wallet.cash < LICENCE })) : note('One taxi as a ' + LADDER[FIRST].name + '. As a ' + LADDER[ALL].name + ' (' + LADDER[ALL].at + ' people carried) you may have eight, with a licence for ' + money(LICENCE) + '.', ''))
    if (all.length) {
      const b = button('Services: ' + (fleet.auto ? 'off the check-in, by themselves' : 'when you say so'), () => { fleet.auto = !fleet.auto; again() }), foot = el('div', 'rw-actions')
      foot.append(b)
      out_.push(foot, note('They hand in every ' + PERIOD / 60 + ' minutes of play. While the game is closed they bring a quarter, for four hours at most.', 'rw-none'))
    }
    return out_
  }

  return {
    fleet, meet, answer, rescueAtPound, guidePound,
    get open() { return step() >= FIRST || fleet.taxis.length > 0 },
    beside(trade) {
      const row = el('div', 'rw-tabs')
      for (const [id, text] of [['trade', 'The trade'], ['mine', 'My taxis']]) { const b = button(text, () => { tab = id; pick = null; again() }, tab === id ? 'rw-tab active' : 'rw-tab'); b.setAttribute('aria-pressed', String(tab === id)); row.append(b) }
      return [row, ...(tab === 'mine' ? mine() : trade())]
    },
    jobs({ tab: at }) {
      if (at !== 'taxi' || !(step() >= FIRST || fleet.taxis.length)) return []
      const all = fleet.taxis, b = button('', () => { tab = 'mine'; pick = null; again() })
      b.append(el('strong', '', 'My taxis'), el('small', '', all.length ? all.filter((t) => t.driver && !t.off).length + ' of ' + all.length + ' on the road  ·  about ' + money(10 * round(fleet.rate(h.hour))) + ' in 10 minutes' + (fleet.event ? '  ·  ' + fleet.event.driver + ' is on the phone' : '') : 'You may have one of your own now, with somebody else at the wheel'), h.tags([['', all.length ? 'Look' : money(TAXI_PRICE)]]))
      return [{ tab: 'taxi', title: 'My taxis', rows: [b] }]
    },
    frame(dt) {
      road(dt)
      poundFrame(dt)
      tow.frame(dt)
      if ((sec += dt) >= 1) { sec -= 1; second() }
    },
    ended({ job, won }) { tow.ended(job, won) },
    // He hoots at one of his own, and the driver hoots back.
    heard(name) {
      if (name !== 'hoot' || !out || out.actor.dist > 45 || blink > 0) return
      blink = 1.6
      out.actor.hazard = true
      h.schedule(() => { if (!out) return; h.stage.play('horn-taxi', 0.6, 1.05); h.say(out.name + ': ' + HELLO[floor(h.random() * HELLO.length)], 3, { key: 'own-hello' }) }, 500)
    },
    landed() { gone(); wait = 10 },
    // Where they are now, as far as the marshal knows: up and down their lines.
    map(g, { X, Y }) {
      if (!fleet.taxis.length) return
      g.save()
      try {
        for (const t of fleet.taxis) {
          const l = lineOf(t.line.id)
          if (!l || !t.driver) continue
          const metres = hypot(l.end.x - l.rank.x, l.end.z - l.rank.z) || 1, p = ((h.played * 9) / metres + t.id * 0.37) % 2, k = t.off ? 0.5 : p < 1 ? p : 2 - p, on = out?.id === t.id ? out.actor.car : { x: l.rank.x + (l.end.x - l.rank.x) * k, z: l.rank.z + (l.end.z - l.rank.z) * k }
          g.beginPath(); g.arc(X(on.x), Y(-on.z), 6.5, 0, 7); g.fillStyle = '#061020'; g.fill()
          g.beginPath(); g.arc(X(on.x), Y(-on.z), 5, 0, 7); g.fillStyle = t.off ? '#8a7230' : YELLOW; g.fill()
          g.font = '700 9px Space, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#061020'; g.fillText(t.number, X(on.x), Y(-on.z) + 3)
        }
      } finally { g.restore() }
    },
    save() { if (fleet.taxis.length) fleet.save() },
    dispose() { if (fleet.taxis.length) fleet.save(); gone(); tow.dispose() },
  }
}
