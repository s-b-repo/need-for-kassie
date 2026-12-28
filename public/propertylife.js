// The lock-ups and the homes in the open city: the gate, the question at the kerb, the cars that stand outside, the night,
// the neighbours in the dark, and the van that comes when a lock-up was found three times. The rules are in property.js,
// what stands there in propertyprops.js, the pages in propertypages.js.
//
//   part.rules            property.js            part.open(id)   the page of a place, as at its gate
//   part.sleep(id, hour), part.take(vehicle)     what the pages do in the world
import { createProperty, HOMES, LOCKUPS, PLOTS, PROBLEMS, PHONES, homeId, homeOf, onPlot, windowLit, sleepHours, DOOR_SETTLE, HOT } from './property.js'
import { createPropertyProps } from './propertyprops.js'
import { createPropertyPages } from './propertypages.js'
import { ITEMS } from './inventory.js'
import { buildUnit } from './units3d.js'

const { hypot, sin, cos, min, max, round, floor, ceil, PI } = Math
const GOLD = '#ffc23d', SEEN = 380, GATE = 14, ASK = 13, HOUR = 150 // seconds of play in an hour of the game
const SEIZED = { share: 0.1, most: 50000 } // of the hot money on him when they have him
const KNOCKS = [
  '“Excuse me. You are the one with light. Can I charge my phone by you?”',
  '“My mother is waiting for a call from Durban, and I have two percent.”',
  '“I brought my own cable. And biscuits.”',
]

export function createPropertyLife(h) {
  if (h.mission) return null
  const { car, city, money, prompts } = h
  const rules = createProperty(h.storage, { played: () => h.played, hours: () => h.calendar.total, random: h.random })
  const props = createPropertyProps(h), spots = h.hide.spots, plots = new Map(city.plots.map((p) => [p.id, p]))
  const wallet = { spend: (n, label) => h.charge(n, label, 'property') }
  const title = (id) => rules.title(id, spots)
  const dist = (p) => hypot(p.x - car.x, p.z - car.z)
  // The street in front of a place: where the trailer puts him, in degrees for world.js arrive().
  const front = (p) => ({ x: p.x - cos(p.h) * 4.2, z: p.z - sin(p.h) * 4.2, h: (((p.h * 180) / PI) % 360 + 360) % 360 })
  // A lock-up of his own is where he hides: not on the drive round the corner, but behind its door.
  function moved(id) { const s = spots.find((x) => x.id === id), p = plots.get(id); if (s && p) { s.x = p.x; s.z = p.z } }
  for (const id of rules.lockups) moved(id)
  h.hide.keeper = {
    has: (id) => rules.has(id), hot: (id) => rules.hot(id) * HOUR, door: (id) => rules.fitted(id, 'door'), careless: HOT.careless, settle: DOOR_SETTLE,
    found(id) { const n = rules.found(id); if (n) tell(n) },
  }

  // ---- what there is to say ----------------------------------------------------------------------------------
  const phone = (from, text, replies = null, fn = null) => h.cases.text(from, text, replies, fn)
  const list = (items) => Object.entries(items).map(([id, n]) => n + ' × ' + ITEMS[id].short.toLowerCase()).join(', ')
  function problem(id, tenant, kind) {
    phone(tenant, PROBLEMS[kind].text + ' (' + homeOf(id.slice(5)).place + ')', PROBLEMS[kind].options.map((o, i) => ({ id: String(i), text: o.label + (rules.costOf(id, i) ? '  ·  ' + money(rules.costOf(id, i)) : '') })), (i) => { answer(id, +i) })
  }
  function answer(id, i) {
    const t = rules.tenant(id), cost = rules.costOf(id, i)
    if (!t?.problem) return false
    if (cost && !h.charge(cost, 'For the tenant in ' + homeOf(id.slice(5)).place, 'property')) { h.say('Need ' + money(cost) + ' for that', 3); return false }
    const r = rules.answer(id, i)
    if (r.pay) h.pay(r.pay, 'Rent, late', 'rent')
    h.say(r.said + (r.left ? ' ' + t.name + ' has moved out' : ''), 5)
    return true
  }
  function tell(n) {
    if (n.type === 'found') h.say('They know the lock-up in ' + spots.find((s) => s.id === n.id)?.place + ' now  ·  hot for ' + (n.days === 1 ? 'a day' : n.days + ' days') + (n.finds === 2 ? '. Once more, and they come with a van' : ''), 7, { level: 'story' })
    else if (n.type === 'coming') {
      phone('Somebody who owes you', 'They have a paper for your lock-up in ' + spots.find((s) => s.id === n.id)?.place + '. A van, in ' + round(n.hours) + ' hours. What is not there they cannot take.')
      h.say('A raid on your lock-up in ' + round(n.hours * HOUR / 60) + ' minutes. Fetch what is in it, or lose half', 8, { level: 'story' })
    } else if (n.type === 'quiet') h.say(title(n.id) + '  ·  quiet again', 4)
    else if (n.type === 'raid') raided(n)
    else if (n.type === 'rent') h.pay(n.amount, n.from.length === 1 ? 'Rent, ' + homeOf(n.from[0].slice(5)).place : 'Rent, ' + n.from.length + ' homes', 'rent')
    else if (n.type === 'problem') problem(n.id, n.tenant, n.problem)
    else if (n.type === 'left') phone(n.tenant, 'I have found something else. The keys are under the pot plant. Everybody knows about the pot plant.')
    else if (n.type === 'rates') {
      const r = rules.settle(h.charge(n.amount, 'Rates', 'property'))
      if (r === 'missed') h.say('The rates bounced: ' + money(n.amount) + '. Three of those and they cut the lights', 6)
      else if (r === 'cut') h.say('Three bills unpaid. The lights at home are cut until the rates are paid. The house stays yours', 8, { level: 'story' })
      else if (r === 'back') h.say('The rates are paid. The lights are on again', 5)
    }
  }

  // ---- the raid ------------------------------------------------------------------------------------------------
  let vans = [], vansFor = 0
  function raided(n) {
    const p = plots.get(n.id), d = dist(p), lost = [list(n.lost), n.cash ? money(n.cash) + ' in notes' : ''].filter(Boolean).join(' and ')
    if (asked === p.id || d < 60) prompts.close('property')
    h.deeds.add(n.empty ? 'raid-empty' : 'raid-lost')
    h.showCallout('Raid', n.empty ? 'They opened an empty lock-up in ' + spots.find((s) => s.id === n.id)?.place : 'They took ' + lost, n.empty ? 'mint' : 'red', 4)
    phone('Somebody who owes you', n.empty ? 'Four men, a ram and a dog, for a broom and a chair. I have never enjoyed a morning so much.' : 'They were there. Gone: ' + lost + '. The rest they did not find.')
    if (d < 320) show(p)
    // Standing in front of it when they come is an answer too.
    if (d < 45 && h.chase.heat <= 0) h.raiseChase(2)
  }
  function show(p) {
    clear()
    // Two of theirs across the door, lights going, and gone again after a while.
    for (const [i, x] of [-3.4, 3.6].entries()) {
      const at = onPlot(p, x, 2.6), kind = i ? 'patrol' : 'tactical'
      vans.push(h.actors.add({ id: 'raid-' + i, name: 'KSS', vehicle: i ? 5 : 7, build: { ...h.stock, vehicle: i ? 5 : 7, paint: 7, glow: 0 }, look: () => buildUnit(kind, { detail: h.low ? 0 : 1 }) ?? h.buildCar({ ...h.stock, vehicle: 5, paint: 7 }, { detail: h.low ? 0 : 1 }), x: at.x, z: at.z, h: p.h + (i ? PI + 0.25 : 0.2), siren: true, lights: true, colour: '#66aaff' }))
    }
    vansFor = 75
  }
  function clear() { for (const a of vans) a.remove(); vans = [] }

  // ---- sleeping ------------------------------------------------------------------------------------------------
  let curtain = null, asleep = 0
  function sleep(id, hour) {
    if (h.staying()) return false
    if (h.job) { h.say('There is a job on', 3); return false }
    const hours = sleepHours(h.hour, hour)
    if (rules.lockups.some((x) => rules.raid(x) && rules.raid(x) <= hours && (rules.used(x) || rules.safe(x)))) { h.say('They come for the lock-up before then. Move your things first', 5); return false }
    h.closePanel()
    prompts.close('property')
    curtain ??= (() => { const d = h.el('div', 'pr-curtain'); h.root.append(d); return d })()
    curtain.classList.add('on')
    asleep = 0.7
    pending = { id, hours, hour }
    return true
  }
  let pending = null
  function wake() {
    const { id, hours } = pending, rest = hours >= 4 ? rules.rest(id, h.calendar.day) : 0, was = car.damage
    pending = null
    if (h.nightOut?.pass) h.nightOut.pass(hours * 60)
    else h.passTime(hours)
    if (rest && was > 0) { car.damage = max(0, was - rest); h.wear.repair(rest); h.features.run('save') }
    h.deeds.add('slept')
    h.cue('slept', { hours })
    curtain.classList.remove('on')
    h.showCallout(h.clockOf(h.hour), title(id) + (rest && was > 0.01 ? '  ·  somebody has been at the car: ' + round((was - car.damage) * 100) + ' % better' : ''), 'mint', 3.5)
  }

  // ---- his cars -------------------------------------------------------------------------------------------------
  let parked = [], parkedAt = null
  // As many as the yard takes: the dearest first, for the neighbours.
  function garage(id) {
    const room = homeOf(id.slice(5))?.cars ?? 0
    const all = h.ownCars().sort((a, b) => (h.wallet.price?.(b.vehicle) || 0) - (h.wallet.price?.(a.vehicle) || 0))
    const mine = all.find((c) => c.vehicle === h.build.vehicle), rest = all.filter((c) => c !== mine)
    return { here: (mine ? [mine] : []).concat(rest.slice(0, max(0, room - (mine ? 1 : 0)))), away: max(0, all.length - room) }
  }
  function unpark() { for (const a of parked) a.remove(); parked = []; parkedAt = null }
  function park(p) {
    unpark()
    parkedAt = p.id
    const gap = p.gate ? p.gate[1] : 2.2, cars = garage(p.id).here.filter((c) => c.vehicle !== h.build.vehicle).slice(0, h.low ? 1 : 3)
    cars.forEach((build, i) => {
      // Against the wall on both sides of the gate, the way the street runs.
      const x = [1, -1, 1][i] * (gap + 3.1 + (i > 1 ? 5.4 : 0)), at = onPlot(p, x, 1.15)
      if (city.inBuilding(at.x, at.z) || city.offRoad(at.x, at.z) < 0.4) return
      parked.push(h.actors.add({ id: 'home-car-' + i, vehicle: build.vehicle, build, x: at.x, z: at.z, h: p.h, lights: false, onHit: () => { h.say('That one is yours as well', 3, { key: 'own-car' }) } }))
    })
  }
  function take(vehicle) {
    if (!h.takeCar(vehicle)) { h.say('Not now', 3); return false }
    parkedAt = null
    h.deeds.add('car-from-home')
    h.closePanel()
    h.say('You took the other one. ' + (car.damage > 0.1 ? 'It is as you left it, dents and all' : 'It started first time'), 4)
    return true
  }

  // ---- around him ------------------------------------------------------------------------------------------------
  const homes = PLOTS.filter((p) => p.id.startsWith('home-')).map((p) => plots.get(p.id)), sheds = PLOTS.filter((p) => !p.id.startsWith('home-')).map((p) => plots.get(p.id))
  const nearest = (all) => all.reduce((a, p) => { const d = dist(p); return !a || d < a.d ? { p, d } : a }, null)
  const placed = (p) => ({ id: p.id, style: p.style, x: p.x, z: p.z, h: p.h, deep: p.deep, y: city.surface(p.x, p.z, h.ground(p.x, p.z) + 1).y })
  const loaded = (p) => city.has(floor(p.x / h.TILE), floor(-p.z / h.TILE)) && (!p.gate || !!p.way)
  let home = null, shed = null, scan = 0, sec = 0, at = 0, asked = null, hinted = null, warned = -99, dark = false, calls = 0, askIn = 0, broke = null
  const inside = (p) => { const dx = car.x - p.x, dz = car.z - p.z; return dx * cos(p.h) + dz * sin(p.h) > 0.6 && Math.abs(dz * cos(p.h) - dx * sin(p.h)) < 2.1 && dx * cos(p.h) + dz * sin(p.h) < p.deep }
  function look() {
    const a = nearest(homes), b = nearest(sheds)
    home = a.d < SEEN && loaded(a.p) ? a.p : null
    shed = b.d < SEEN && loaded(b.p) ? b.p : null
    if (home) {
      const mine = rules.has(home.id), q = homeOf(home.id.slice(5)), let_ = rules.tenant(home.id)
      props.home(placed(home), { mine, name: q.name, price: money(q.price), lit: windowLit({ night: h.night, lit: h.litAt(home.x, home.z), inverter: rules.fitted(home.id, 'inverter'), cut: !!mine && !let_ && rules.cut }) })
      if (rules.home === home.id && a.d < 330) { if (parkedAt !== home.id) park(home) } else if (parkedAt) unpark()
    } else { props.home(null); if (parkedAt) unpark() }
    if (shed) {
      const mine = rules.has(shed.id), s = spots.find((x) => x.id === shed.id)
      props.lockup(placed(shed), { mine, name: s.place, price: money(LOCKUPS[shed.id].price), hot: mine && rules.hot(shed.id) > 0, lit: h.night > 0.35 && h.litAt(shed.x, shed.z) })
    } else props.lockup(null)
  }
  // The door is open when he comes, and shut when he stands in it with the engine off.
  function doors() {
    if (home?.gate) { const on = rules.has(home.id) && !rules.tenant(home.id) && dist(home) < GATE; home.open = on; props.open('gate', on); if (home.way) home.way.down = on && props.gate > 0.8 }
    if (shed) {
      const mine = rules.has(shed.id), here = mine && inside(shed), on = mine && dist(shed) < GATE && !(here && car.speed < 0.4 && (rules.fitted(shed.id, 'door') || car.hidden))
      shed.open = on || here
      props.open('door', on)
      if (shed.way) shed.way.down = here || (on && props.door > 0.8)
    }
  }
  function question(p) {
    const id = p.id, mine = rules.has(id), isHome = rules.isHome(id), t = rules.tenant(id), price = rules.priceOf(id)
    const who = isHome ? homeOf(id.slice(5)).name + ', ' + homeOf(id.slice(5)).place : title(id)
    if (!mine) return prompts.ask({ id: 'property', who, colour: GOLD, seconds: 14, text: isHome ? homeOf(id.slice(5)).text : 'A roller door, four walls and no neighbours who talk. Yours if you want it.', options: [
      { label: 'Have a look', note: money(price), side: 'hustle', fn: () => { pages.open(id) } }, { label: 'Drive on', side: 'duty', fn: () => {} }] })
    if (t) return prompts.ask({ id: 'property', who: t.name, colour: GOLD, seconds: 10, text: t.problem ? PROBLEMS[t.problem].text : t.mood > 70 ? '“Landlord! Come in, there is tea.”' : t.mood > 40 ? '“Everything is fine. The rent is on its way.”' : '“Oh. It is you.”', options: [
      { label: 'Talk about it', side: 'heart', fn: () => { pages.open(id) } }, { label: 'Just passing', side: 'duty', fn: () => {} }] })
    const hot = h.chase.heat > 0
    prompts.ask({ id: 'property', who, colour: GOLD, seconds: 14, text: hot ? 'Out of their sight. The paint booth is open.' : isHome ? (h.night > 0.4 ? 'The street is quiet. The bed is inside.' : 'The kettle is where you left it.') : rules.raid(id) ? 'They are on their way here. Take what you can.' : 'Nobody looked up when you turned in.', options: [
      { label: hot ? 'Paint booth' : 'Go in', side: 'heart', fn: () => { if (hot && h.chase.seen) return h.say('Not while they can see you', 3); pages.open(id, hot ? 'booth' : null) } },
      ...(!hot ? [{ label: 'Sleep till 06:00', note: ceil(sleepHours(h.hour, 6)) + ' h', side: 'hustle', fn: () => { sleep(id, 6) } }] : []),
      { label: 'Drive on', side: 'duty', fn: () => {} }] })
  }
  function hotBooth(p) {
    return rules.isLock(p.id) && rules.has(p.id) && rules.fitted(p.id, 'booth') && h.chase.heat > 0 && !h.chase.seen
      && !h.job && !h.mission && !h.bust && !(h.wreck > 0) && !h.travelling && !h.paused && !h.cutting && !h.netSquad
      && !h.features?.get?.('court')?.court?.booked && !prompts.asking && h.$?.('panel')?.hidden !== false
  }
  function kerb(dt) {
    const p = [home, shed].filter(Boolean).reduce((a, q) => (!a || dist(q) < dist(a) ? q : a), null)
    if (!p) { if (asked) prompts.close('property'); asked = null; at = 0; return }
    const d = dist(p)
    if ((d > 45 || (h.chase.heat > 0 && h.chase.seen)) && asked) { asked = null; prompts.close('property') }
    if (d < 70 && !rules.has(p.id) && hinted !== p.id && car.speed < 18 && h.quiet() && rules.first('sign-' + (rules.isHome(p.id) ? 'home' : 'lock'))) {
      hinted = p.id
      h.say(rules.isHome(p.id) ? 'A house of your own is for sale here  ·  stop at the gate' : 'That roller door can be yours  ·  stop in front of it', 6)
    }
    const canAsk = (h.quiet() && !(h.chase.heat > 0)) || hotBooth(p)
    at = d < ASK && car.speed < 1 && !h.borrowed && canAsk ? at + dt : 0
    if (at > 1 && asked !== p.id) { asked = p.id; question(p) }
  }
  // Load-shedding at home: his window is the only one, and that is seen.
  function neighbours() {
    const id = rules.home, p = id && plots.get(id)
    if (!p) return
    const off = !h.litAt(p.x, p.z)
    if (off !== dark) { dark = off; calls = 0; askIn = 6 }
    if (!off || calls >= PHONES || !rules.fitted(id, 'inverter') || rules.cut || dist(p) > 60 || car.speed > 3 || !h.quiet() || (askIn -= 1) > 0) return
    askIn = 40
    const text = KNOCKS[calls]
    prompts.ask({ id: 'neighbour', who: ['A neighbour', 'The girl from number nine', 'Oom Dirk from across the road'][calls], colour: GOLD, text, options: [
      { label: 'Come in', side: 'heart', fn: () => { calls++; rules.charged(); h.fame.note('neighbour'); h.deeds.add('phone-charged'); h.cue('neighbour'); return calls >= PHONES ? 'That is every plug in the house. The street will remember it.' : 'Plug it in by the kettle.' } },
      { label: 'Not tonight', side: 'duty', fn: () => { calls = PHONES; return 'The gate goes quiet.' } }] })
  }
  function lookout() {
    if (!shed || !rules.fitted(shed.id, 'lookout') || !rules.has(shed.id) || dist(shed) > 260 || h.now - warned < 60) return
    const tail = h.cases.tail, who = tail && hypot(tail.x - shed.x, tail.z - shed.z) < 200 ? 'tail' : h.patrolNear(200) ? 'patrol' : ''
    if (!who) return
    warned = h.now
    phone('The boy on the corner', who === 'tail' ? 'There is a grey car that has been behind you since the robots. Do not turn in here.' : 'Blue lights two streets away. Drive past, come back.')
  }
  function second() {
    for (const n of rules.tick()) tell(n)
    neighbours()
    lookout()
    if (vans.length && ((vansFor -= 1) < 0 || vans[0].dist > 420)) clear()
    const bill = rules.cut
    if (broke !== null && broke !== bill) scan = 0
    broke = bill
  }

  const api = {
    rules, props, wallet, garage, take, sleep, answer, title, front, plots, spots, dist,
    // What hot money he can put away, and what comes out again.
    bank(id, n) { const k = min(n, h.book.hot, rules.safeRoom(id) - rules.safe(id)); if (!(k > 0) || !h.book.spend(k)) return 0; const got = rules.bank(id, k); if (got < k) h.book.heat(k - got); return got },
    draw(id, n) { const k = rules.draw(id, n); if (k) h.book.heat(k); return k },
    bought(id) {
      if (rules.isLock(id)) moved(id)
      h.deeds.add(rules.isLock(id) ? 'lock-up-bought' : 'home-bought')
      h.cue('property-bought', { id })
      h.playToneFX('level')
      h.showCallout(rules.isHome(id) ? 'The keys are yours' : 'Your own lock-up', title(id), 'gold', 3.5)
      scan = 0
      asked = id
    },
    changed() { scan = 0; parkedAt = null },
  }
  const pages = createPropertyPages(h, api)

  return Object.assign(api, {
    open: pages.open,
    frame(dt) {
      if ((scan -= dt) <= 0) { scan = 0.5; look() }
      doors()
      props.frame(dt, h.night)
      kerb(dt)
      if ((sec += dt) >= 1) { sec = 0; second() }
      if (asleep > 0 && (asleep -= dt) <= 0 && pending) wake()
    },
    // The hooter at his own gate asks again.
    heard(name) { if (name === 'hoot') { const p = [home, shed].filter((q) => q && dist(q) < ASK)[0]; if (p && car.speed < 1) { asked = null; at = 0.8 } } },
    landed() { home = shed = null; scan = 0; asked = null; prompts.close('property'); if (parkedAt) unpark(); clear() },
    // Notes with numbers somebody wrote down do not go home with a man who was caught: a tenth of what he has on him. What
    // lies in a safe is not on him. The first time it is only said.
    caught() {
      const n = min(SEIZED.most, floor(h.book.hot * SEIZED.share))
      if (n < 500) return false
      if (rules.first('seized')) h.say('They counted your hot money and gave it back, this once. Next time they keep a tenth. A safe is not on you', 8, { level: 'story' })
      else if (h.book.spend(n)) { h.deeds.add('hot-seized'); h.say('They kept ' + money(n) + ' of the hot money on you. What lies in a safe they never saw', 6) }
      return false
    },
    tune(what, value) {
      const c = rules.wears
      if (c.tune !== what) return value
      return c.add ? min(0.9, value + c.add) : value * c.times
    },
    marks: () => HOMES.filter((q) => rules.has(homeId(q))).map((q) => { const p = plots.get(homeId(q)); return { x: p.x, z: p.z, colour: rules.home === p.id ? GOLD : '#c9a45a', r: rules.home === p.id ? 6 : 4, edge: rules.home === p.id && dist(p) < 1500 } }),
    map(g, { X, Y }) {
      // A house for what is his, a hollow one for what he could buy.
      for (const q of HOMES) {
        const id = homeId(q), p = plots.get(id), x = X(p.x), y = Y(-p.z), mine = rules.has(id), s = rules.home === id ? 11 : 8
        g.beginPath(); g.moveTo(x - s, y); g.lineTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x + s * 0.7, y); g.lineTo(x + s * 0.7, y + s * 0.8); g.lineTo(x - s * 0.7, y + s * 0.8); g.lineTo(x - s * 0.7, y); g.closePath()
        g.lineWidth = 4; g.strokeStyle = '#061020'; g.stroke()
        g.fillStyle = mine ? GOLD : '#061020'; g.fill()
        g.lineWidth = 1.6; g.strokeStyle = mine ? '#fff' : GOLD; g.stroke()
      }
      const p = rules.home && plots.get(rules.home)
      if (!p) return
      g.font = '700 16px Space, sans-serif'; g.lineWidth = 4; g.strokeStyle = '#061020'; g.fillStyle = GOLD
      g.strokeText('Home', X(p.x) + 14, Y(-p.z) + 5); g.fillText('Home', X(p.x) + 14, Y(-p.z) + 5)
    },
    places: () => [
      ...(rules.home ? [{ name: 'Go home', note: title(rules.home), at: title(rules.home), ...front(plots.get(rules.home)) }] : []),
      ...rules.lockups.map((id) => ({ name: title(id), note: rules.raid(id) ? 'They are coming' : rules.hot(id) > 0 ? 'Hot for ' + ceil(rules.hot(id)) + ' h' : 'Quiet', ...front(plots.get(id)) })),
    ],
    menu: ({ action }) => [{ group: 'Services', rows: [action('Property', rules.owned.length ? rules.owned.length + ' of your own' : 'Nothing yet', () => { h.features.get('papers').open('Property') })] }],
    papers: () => [{ tab: 'Property', at: 9, body: pages.papers }],
    save() { rules.flush() },
    dispose() { rules.flush(); unpark(); clear(); curtain?.remove(); props.dispose(); h.hide.keeper = null },
  })
}
