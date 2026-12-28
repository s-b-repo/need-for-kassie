// Petrol on the road: the gauge under the speed, the man or the woman at the pump, the queue on a Tuesday evening, the
// stations that are dark, the jerry can. The rules and the prices are in fuel.js; what is broken belongs to workshop.js,
// and a station only gets the roadside patch from there.
//
//   const court = h.features.get('fuel')
//     court.fuel                the tank (fuel.js)          court.section()   its part of the Kasi page (kasi.js)
//     court.nearest(n)          the n nearest stations: [{ x, z, d, name, id, open, how, price }]
//     court.open(st)            the card of a station       court.serviceHere()   a workshop does the hourly service too
import { createFuel, createSlip, priceOn, nextPrice, queueAt, station, costOf, litresFor, unitOf, electric, tankOf, CAN, DEAR, KWH, LOW, RESERVE, MODES, QUEUE, TIP_REGULAR, MINUTES } from './fuel.js'
import { cutOf } from './carwear.js'
import { kerb, metres } from './jobkit.js'
import { shopSign } from './shopsign.js'

const { hypot, sin, cos, min, max, ceil, floor, round, abs, atan2 } = Math
export const REACH = 30 // metres from the mapped point, or 25 from a pump
const LEAVE = 60, TIPS = [5, 10, 20], OIL = 85, PIE = 45, SLIP = 50
const COLOUR = '#7fe38a', DARK = '#66707f', ALARM = '#ff9d5c'
export const MODE_NAME = { easy: 'Easy', real: 'Real', off: 'Off' }
const LIVERY = [{ board: '#e9f6f4', trim: '#0f6d70', ink: '#0f6d70' }, { board: '#f7e9ee', trim: '#6d1746', ink: '#6d1746' }, { board: '#fdf3dc', trim: '#8a4a05', ink: '#8a4a05' }]
const UNIFORM = [0x149093, 0x8a1c55, 0xd9820e]

// What is said at a pump. The joke is on Sbu, the price or the lights.
export const SAID = {
  hello: ['Fill her up, driver?', 'You have come to the right pump. It is the only one that works.', 'Switch off, handbrake up, and tell me what you want.', 'Eish, that needle is lying down.'],
  regular: ['My driver! I kept this pump warm for you.', 'There he is. Straight in, never mind them.', 'You again. The car drinks more than my uncle.'],
  full: ['Full to the neck. Do not brake too hard.', 'She clicked. That is all of it.', 'There. Now it is worth more than the car.'],
  part: ['That will get you there. Coming back is another story.', 'It is a splash, but it is an honest splash.'],
  tyres: ['The front left was on holiday. It is back at work.', 'Two bar all round. You were driving on hope.'],
  oil: ['Oil was low, water was lower. Now they are friends.', 'The dipstick came out dry and ashamed. Topped up.'],
  screen: ['Bugs off. That one had a family.', 'Now you can see what you hit.'],
  pie: ['Steak and something. Do not ask the something. It is hot like the sun, blow first.', 'Pie and a cold one. Mind the seat.'],
  can: ['Ten litres in the boot. Smoke somewhere else.', 'For the day you believe the gauge.'],
  patch: ['Cable ties and a prayer. The prayer is free.', 'It holds. Do not look at it for too long.'],
  small: ['Five rand. I will tell the children.', 'Every little bit. This is a little bit.'],
  good: ['Shot, driver! Go well.', 'Sharp sharp. I will remember this car.', 'May your robots all be green.'],
  best: ['Twenty! I am getting the good cloth.', 'You are a gentleman, whatever they say on the radio.'],
}

export function createForecourt(h) {
  if (h.mission) return null
  const { car, el, button, money, city, barriers, prompts } = h
  const fuel = createFuel(h.storage, { played: () => h.played, hours: () => h.calendar.total }), slip = createSlip()
  const pick = (list) => list[floor(h.random() * list.length) % list.length]
  const v = () => h.build.vehicle, on = () => fuel.mode !== 'off' && !h.borrowed
  const perUnit = (p) => 'R' + p.toFixed(2) + (electric(v()) ? ' a unit' : ' a litre')
  const amount = (n) => (n < 10 ? n.toFixed(1) : String(round(n))) + ' ' + unitOf(v())
  // A race and somebody else's car use nothing; a job, and a long chase, never leave him standing.
  const hold = () => (h.borrowed || h.job?.racers || h.job?.race || h.job?.kind === 'dash' ? 'free' : h.job || h.chase.heat >= 3 ? 'floor' : '')

  // ---- the stations ------------------------------------------------------------------------------------------------
  const known = new Map(), near_ = []
  const brand = (p) => { const k = round(p.x) + ',' + round(p.z); if (!known.has(k)) known.set(k, { ...station(p.x, p.z), x: p.x, z: p.z }); return known.get(k) }
  const where = (st) => (st.name ??= st.brand + ' ' + (h.suburbAt(st.x, st.z)?.[0] ?? 'Garage'))
  const tariff = (st) => { const base = electric(v()) ? KWH.price : priceOn(h.calendar.date); return round(base * (how(st) === 'generator' ? 1 + DEAR : 1) * 100) / 100 }
  const how = (st) => (h.litAt(st.x, st.z) ? 'mains' : st.generator ? 'generator' : 'dark')
  function nearest(n = 1, ok = () => true) {
    near_.length = 0
    for (const p of barriers.stations) {
      const d = hypot(p.x - car.x, p.z - car.z)
      if (near_.length === n && d >= near_[n - 1].d) continue
      const st = brand(p)
      if (!ok(st)) continue
      near_.push({ st, d })
      near_.sort((a, b) => a.d - b.d)
      if (near_.length > n) near_.pop()
    }
    return near_.map(({ st, d }) => ({ x: st.x, z: st.z, d, st, id: st.id, name: where(st), how: how(st), open: how(st) !== 'dark', price: tariff(st) }))
  }
  const open_ = (st) => how(st) !== 'dark' && !fuel.barred(st.id)
  function guide(p) { h.setGps(p.name, p.x, p.z); h.closePanel() }

  // ---- the board at the kerb and the person at the pump ---------------------------------------------------------------
  let board = null, shown = '', staffed = '', spots = []
  try {
    board = shopSign('Shesha', { line: 'R00.00 a litre', foot: 'Open' })
    board.visible = false
    h.scene.add(board)
    h.renderer.compile?.(board, h.camera, h.scene)
  } catch { board = null }
  function paint(st) {
    if (!board) return
    const state = how(st), queue = queueAt(h.calendar.date, h.calendar.hour, st.id), face = [st.id, state, tariff(st), queue > 0].join()
    if (face === shown) return
    if (!shown.startsWith(st.id + ',')) {
      const r = city.nearestRoad(st.x, st.z, 80, (e) => !e.dead && e.kind >= 1 && e.kind <= 7 && !e.lift && !(e.flags & (h.F.bridge | h.F.tunnel)))
      board.visible = false
      if (!r) return // its streets are not there yet: again at the next look
      const side = (st.x - r.x) * -cos(r.h) + (st.z - r.z) * -sin(r.h) >= 0 ? 1 : -1, off = r.e.width / 2 + 2.6, back = 15 * side
      const x = r.x - cos(r.h) * off * side - sin(r.h) * back, z = r.z - sin(r.h) * off * side + cos(r.h) * back
      board.position.set(x, city.surface(x, z, h.ground(x, z) + 1).y, z)
      board.rotation.y = -r.h + (side > 0 ? 0 : Math.PI)
      board.visible = !city.inBuilding(x, z)
    }
    shown = face
    const g = board.material.map.image.getContext('2d'), c = LIVERY[['Shesha', 'Hamba', 'Goldwave'].indexOf(st.brand)]
    g.fillStyle = state === 'dark' ? '#8b8f94' : c.board; g.fillRect(0, 0, 768, 280)
    g.fillStyle = c.trim; g.fillRect(0, 0, 768, 78); g.fillRect(0, 226, 768, 54)
    g.textAlign = 'center'
    g.fillStyle = '#fff'; g.font = 'italic 900 64px Barlow, sans-serif'; g.fillText(st.brand.toUpperCase(), 384, 62, 700)
    g.fillStyle = state === 'dark' ? '#3a3d42' : c.ink; g.font = '900 118px Barlow, sans-serif'
    g.fillText(state === 'dark' ? 'NO POWER' : 'R' + (state === 'generator' ? round(priceOn(h.calendar.date) * (1 + DEAR) * 100) / 100 : priceOn(h.calendar.date)).toFixed(2), 384, 192, 720)
    g.fillStyle = '#fff'; g.font = '700 34px Barlow, sans-serif'
    g.fillText(state === 'dark' ? 'Pumps off until the lights are back' : queue ? 'Goes up tomorrow. Queue here' : state === 'generator' ? 'On the generator, 10% dearer' : 'Petrol 95  •  Pies  •  Air is free', 384, 265, 720)
    board.material.map.needsUpdate = true
    board.material.emissiveIntensity = state === 'dark' ? 0 : 0.22
  }
  // Somebody in the colours of the place, standing at the pumps.
  function standBy(st) {
    if (staffed === st.id) return
    // The end of an island, where no car stands: the first pump, away from the next one.
    const [pump, next] = barriers.blocks(st.x, st.z, 45).filter((b) => b.kind === 'fuel')
    spots = []
    if (!pump || !next) return
    staffed = st.id
    let a = atan2(pump.x - next.x, next.z - pump.z), x = 0, z = 0, free = false
    // Many a forecourt is mapped with its roof as a building, and nobody is put inside one: then as near as there is open ground.
    for (let k = 0; k < 40 && !free; k++) { const t = a + k * 0.785, r = k < 1 ? 1.4 : 2 + floor(k / 8) * 2.2; x = pump.x + sin(t) * r; z = pump.z - cos(t) * r; free = !city.inBuilding(x, z) }
    if (!free) return
    a = atan2(pump.x - x, z - pump.z)
    if (hypot(pump.x - x, pump.z - z) < 1.6) a += Math.PI
    spots = [{ key: 'pump' + st.id, kind: 'cast', n: 1, x, z, h: a, cast: [{ role: 'attendant', x, z, h: a, act: 8, figure: /^(Sis|Lerato|Naledi)/.test(st.attendant) ? 'woman' : 'worker', top: UNIFORM[['Shesha', 'Hamba', 'Goldwave'].indexOf(st.brand)], legs: 0x1c2433 }] }]
  }
  // The evening before it goes up: a row of cars along the kerb with their hazards on.
  let line = [], lined = ''
  function queueUp(st, n) {
    const want = st && n ? st.id : ''
    if (want === lined) return
    for (const a of line) a.remove()
    line = []
    lined = want
    if (!want) return
    const r = city.nearestRoad(st.x, st.z, 80, (e) => !e.dead && e.kind >= 1 && e.kind <= 7 && !e.lift)
    if (!r) return
    const side = (st.x - r.x) * -cos(r.h) + (st.z - r.z) * -sin(r.h) >= 0 ? 1 : -1
    for (let i = 0; i < min(n, h.low ? 3 : 6); i++) {
      const back = (22 + i * 6.6) * side, p = kerb(h, r.x - sin(r.h) * back, r.z + cos(r.h) * back, { out: 1.1, side, kinds: [1, 7], length: 0 })
      if (p) line.push(h.actors.add({ id: 'queue' + i, vehicle: [9, 1, 3, 0, 21, 10][i], build: { paint: (i * 3 + 1) % 8 }, x: p.x, z: p.z, h: p.h, hazard: true, lights: true }))
    }
  }

  // ---- stopping at a pump -------------------------------------------------------------------------------------------------
  let visit = null, card = null, still = 0, look = 0
  function here() {
    const pump = barriers.blocks(car.x, car.z, 25).some((b) => b.kind === 'fuel'), n = nearest(1)[0]
    return n && (n.d < REACH || (pump && n.d < 90)) ? n.st : null
  }
  const room = () => fuel.room(v()), wallet = () => h.wallet.cash - slip.total
  const worth = (st, rand = Infinity) => { const p = tariff(st), l = min(room(), litresFor(min(rand, wallet()), p)); return { litres: l, cost: min(wallet(), costOf(l, p)) } }
  function pour(st, rand) {
    const w = worth(st, rand)
    if (w.cost < 1) return null
    fuel.fill(v(), w.litres)
    h.deeds.add('petrol')
    for (const k in warned) delete warned[k]
    return w
  }
  function stopped(st) {
    visit ??= { st, tipped: false }
    if (visit.asked) return
    visit.asked = true
    const bar = fuel.barred(st.id), state = how(st), n = fuel.regular(st.id) ? 0 : visit.waited ? 0 : queueAt(h.calendar.date, h.calendar.hour, st.id)
    if (bar) return h.say('“You. No. I had to pay for that myself.” Come back in ' + ceil(bar) + ' hours', 5, { key: 'pump' })
    if (state === 'dark') {
      const o = h.mains.outage(h.blockAt(st.x, st.z)), p = nearest(1, open_)[0]
      return void prompts.ask({ id: 'pump', who: st.attendant, colour: DARK, text: 'No power, no pumps. We are sitting here like you.' + (o ? ' Back at ' + h.clockOf(o.to % 24) + '.' : ''), seconds: 12, options: [
        ...(p ? [{ label: 'Who is open?', note: metres(p.d), side: 'hustle', fn: () => { guide(p); return p.name + (p.how === 'generator' ? ' has a generator.' : ' has power.') + ' It is on your sat-nav.' } }] : []),
        ...(h.car.damage > 0.02 ? [patchOption()] : []),
        { label: 'Another time', side: 'duty', fn: () => {} },
      ] })
    }
    if (n && on()) return void prompts.ask({ id: 'pump', who: st.attendant, colour: COLOUR, text: 'It goes up tomorrow and the whole suburb knows it. ' + n + ' cars before you.', seconds: 14, options: [
      { label: 'Wait my turn', note: n * QUEUE.minutes + ' min', side: 'duty', can: () => !h.stays(), fn: () => { h.passTime((n * QUEUE.minutes) / 60); visit.waited = true; again = 0.6 } },
      { label: 'Pay to go in front', note: money(SLIP), side: 'hustle', can: () => h.wallet.cash >= SLIP, fn: () => { if (h.charge(SLIP, 'To the front of the petrol queue', 'fuel')) { visit.waited = true; again = 3; return 'Behind you somebody hoots for a very long time.' } } },
      { label: 'Come back later', side: 'duty', fn: () => {} },
    ] })
    // With nothing to do for him they only come when he stands at the pump itself.
    if (needs(st) || barriers.blocks(car.x, car.z, 9).some((b) => b.kind === 'fuel')) greet(st)
  }
  const needs = (st) => (on() && room() > tankOf(v()) * 0.04 && worth(st).cost >= 10) || (car.damage > 0.02 && !h.features.get('workshop').patched)
  const patchOption = () => ({ label: 'Tape it up', note: money(h.fixCost()), side: 'hustle', can: () => !h.features.get('workshop').why(), fn: () => (h.features.get('workshop').patch() ? pick(SAID.patch) : undefined) })
  let again = 0
  function greet(st) {
    const w = worth(st), hurt = car.damage > 0.02 && !h.features.get('workshop').patched, need = on() && w.litres > tankOf(v()) * 0.04 && w.cost >= 10
    // The recorded voice asks whether to fill it up, so it only speaks when there is something to fill.
    if (need) h.cue('fuel')
    else if (hurt) h.cue('repair')
    prompts.ask({ id: 'pump', who: st.attendant + ', ' + where(st), colour: COLOUR, text: pick(fuel.regular(st.id) ? SAID.regular : need ? SAID.hello : ['Tyres, oil, a pie? You look like a pie.', 'Nothing to pour, but I can do the windscreen.']), seconds: 14, options: [
      ...(need ? [{ label: w.litres >= room() - 0.01 ? (electric(v()) ? 'Charge it up' : 'Fill it up') : 'What I can afford', note: money(w.cost), side: 'hustle', fn: () => quick(st) }] : hurt ? [patchOption()] : []),
      { label: 'What else is there?', side: 'heart', fn: () => { show(st) } },
      { label: need ? 'Not now' : 'Only stretching my legs', side: 'duty', fn: () => {} },
    ] })
  }
  function quick(st) {
    const w = pour(st)
    if (!w) return
    h.charge(w.cost, amount(w.litres) + (electric(v()) ? ' at the charger' : ' of petrol'), 'fuel')
    again = 0
    tipLater = { st, t: 0.4 }
    return amount(w.litres) + ', ' + money(w.cost) + '. “' + pick(fuel.share(v()) > 0.99 ? SAID.full : SAID.part) + '”'
  }
  let tipLater = null
  function askTip(st) {
    if (!visit || visit.st !== st || visit.tipped || car.speed > 3) return
    prompts.ask({ id: 'tip', who: st.attendant, colour: COLOUR, text: 'Windscreen is done as well, driver.', seconds: 10, options: [
      { label: 'Ten rand', note: money(10), side: 'heart', can: () => h.wallet.cash >= 10, fn: () => tip(st, 10) },
      { label: 'Five rand', note: money(5), side: 'heart', can: () => h.wallet.cash >= 5, fn: () => tip(st, 5) },
      { label: 'Next time', side: 'duty', fn: () => 'She looks at the windscreen, and then at you.'.replace('She', /^(Sis|Lerato|Naledi)/.test(st.attendant) ? 'She' : 'He') },
    ] })
  }
  function tip(st, rand) {
    if (visit?.tipped || !h.charge(rand, 'Tip at the pump', 'fuel')) return ''
    if (visit) visit.tipped = true
    h.mesh?.userData.dirt?.(min(h.mesh.userData.dirt?.() ?? 0, 0.25))
    const r = fuel.tip(st.id, rand)
    if (r.good) h.deeds.add('good-tip')
    h.noted('tip', { rand })
    if (r.news) { const t = tipOff(); if (t) return '“' + t + '”' }
    if (r.now) return '“I know this car now. Next time there is a queue, drive past it.”'
    return '“' + pick(rand < 10 ? SAID.small : rand < 20 ? SAID.good : SAID.best) + '”'
  }
  // Every fourth good tip: something true, within three kilometres when there is something there.
  let pin = null
  function tipOff() {
    const far = (x, z) => hypot(x - car.x, z - car.z), road = (x, z) => city.nearestRoad(x, z, 60)?.e.name || 'the main road'
    const u = h.traps.state === 'set' ? h.traps.unit : null, put = (x, z, text) => { pin = { x, z, until: h.now + 300 }; return text }
    if (u && far(u.x, u.z) < 3000) return put(u.x, u.z, 'Slow down in ' + road(u.x, u.z) + '. They are behind the bush with the camera, ' + metres(far(u.x, u.z)) + ' from here. It is on your map.')
    const z = (h.unrest?.zones ?? []).find((q) => far(q.x, q.z) < 3000)
    if (z) return put(z.x, z.z, 'They are burning tyres in ' + road(z.x, z.z) + '. Go round. It is on your map.')
    const s = h.hotspots.list.map((q) => ({ q, d: far(q.x, q.z) })).sort((a, b) => a.d - b.d)[0]
    if (s && s.d < 3000) return put(s.q.x, s.q.z, 'Doors locked round ' + s.q.station + ' after dark. They come when you stand at a robot. It is on your map.')
    const b = h.blockAt(car.x, car.z), o = h.mains.next(b, undefined, 24), n = nextPrice(h.calendar.date)
    if (n.days <= 7) return 'It goes ' + (n.up ? 'up' : 'down') + ' in ' + n.days + (n.days === 1 ? ' day' : ' days') + ', to R' + n.price.toFixed(2) + '. ' + (n.up ? 'Fill up before then.' : 'Put in a little and wait.')
    return o ? 'The lights here go off at ' + h.clockOf(o.from % 24) + '. ' + (visit?.st.generator ? 'We have a generator.' : 'We have none, so come before that.') : ''
  }

  // ---- the card -------------------------------------------------------------------------------------------------------------
  let ticking = 0
  function show(st, said = '', from = null) {
    clearInterval(ticking)
    visit ??= { st, tipped: false, asked: true }
    const state = how(st), p = tariff(st), power = state !== 'dark', full = fuel.share(v()), unit = unitOf(v()), good = fuel.good(v()), due = fuel.service(v()), shop = h.features.get('workshop')
    const pump = el('div', 'fc-pump'), face = el('div', 'fc-face'), bar = el('i'), mark = el('u'), digits = el('strong', '', (full * tankOf(v())).toFixed(1))
    face.append(el('small', '', electric(v()) ? 'In the battery' : 'In the tank'), digits, el('small', '', 'of ' + tankOf(v()) + ' ' + unit))
    const gauge = el('div', 'fc-gauge')
    gauge.append(bar, mark)
    bar.style.transform = 'scaleX(' + (from ?? full) + ')'
    pump.append(face, gauge)
    if (from !== null && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const t0 = performance.now()
      ticking = setInterval(() => {
        const k = min(1, (performance.now() - t0) / 1100), now = from + (full - from) * k
        bar.style.transform = 'scaleX(' + now + ')'
        digits.textContent = (now * tankOf(v())).toFixed(1)
        if (k >= 1 || !up()) clearInterval(ticking)
      }, 40)
    } else bar.style.transform = 'scaleX(' + full + ')'
    const status = el('div', 'rw-status')
    status.append(h.chip(electric(v()) ? 'Charging' : 'Petrol 95', perUnit(p)), h.chip('Pumps', !power ? 'no power' : state === 'generator' ? 'on the generator' : 'open'), h.chip('Service', due.late ? 'overdue' : due.left <= 0 ? 'due now' : 'in ' + ceil(due.left / 60) + ' min'), h.chip('In the wallet', money(wallet())))
    const list = el('div', 'fc-list')
    const item = (key, title, note, about, fn, no = '') => {
      const b = button('', fn)
      b.dataset.key = key
      b.disabled = !!no
      b.append(el('strong', '', title), el('b', '', note), el('small', '', no || about))
      list.append(b)
    }
    const take = (label, rand, said_, fn) => () => { if (wallet() < rand) return show(st, 'That is ' + money(rand - wallet()) + ' more than you have.'); fn(); if (rand) slip.add(label, rand); show(st, '“' + pick(SAID[said_]) + '”') }
    const petrol = (rand) => () => { const was = fuel.share(v()), w = pour(st, rand); if (!w) return; slip.add(amount(w.litres) + (electric(v()) ? ' charged' : ' of petrol'), w.cost); show(st, '“' + pick(fuel.share(v()) > 0.99 ? SAID.full : SAID.part) + '”', was) }
    const w = worth(st), shut = !on() ? (h.borrowed ? 'The owner sees to that' : 'Fuel is switched off: menu, Driving') : !power ? 'No power, no pumps' : room() < 0.05 ? 'It is full' : w.cost < 1 ? 'Not a cent left for it' : ''
    item('1', w.litres < room() - 0.01 && !shut ? 'What you can afford' : electric(v()) ? 'Charge it up' : 'Fill it up', shut ? '' : money(w.cost), shut ? '' : amount(w.litres) + ' at ' + perUnit(p), petrol(Infinity), shut)
    for (const [key, rand] of [['2', 200], ['3', 100]]) { const o = worth(st, rand); item(key, money(rand) + ' worth', shut ? '' : amount(o.litres), 'The needle moves, a little', petrol(rand), shut || (w.cost <= rand ? 'Less than that fills it' : wallet() < rand ? 'You are short' : '')) }
    item('4', 'Tyres', 'Free', '8% less petrol for 30 km', take('', 0, 'tyres', () => fuel.pump(v())), !on() ? shut : good.tyres > 25000 ? 'They are right. ' + metres(good.tyres) + ' to go' : '')
    item('5', 'Oil and water', money(OIL), 'The next service waits twice as long, for 30 km', take('Oil and water', OIL, 'oil', () => fuel.oil(v())), !on() ? shut : good.oil > 25000 ? 'Topped up. ' + metres(good.oil) + ' to go' : '')
    item('6', 'Windscreen', 'Free', 'And the worst of the dust off the car', take('', 0, 'screen', () => h.mesh?.userData.dirt?.(min(h.mesh.userData.dirt?.() ?? 0, 0.25))), (h.mesh?.userData.dirt?.() ?? 1) <= 0.25 ? 'You can see right through it' : '')
    item('7', 'Pie and a cooldrink', money(PIE), 'Half a boost tank, and a cooldrink for later', take('Pie and cooldrink', PIE, 'pie', () => { car.tank = min(h.worse?.cap ?? 1, car.tank + 0.5); h.nightOut?.inv.add('cooldrink', 1, v()) }), !power ? 'The oven is off' : '')
    const inv = h.nightOut?.inv
    item('8', 'Jerry can', money(CAN.price), 'Ten litres for the boot: I, then use it', take('Jerry can', CAN.price, 'can', () => inv.add('jerry', 1, v())), !on() ? shut : electric(v()) ? 'It does not burn anything' : !inv?.fits('jerry', 1, v()) ? 'No room in the boot for one' : '')
    const no = shop.why({ still: true })
    item('9', 'Tape it up', no ? '' : money(h.fixCost()), 'A patch, until a workshop sees it', () => { if (shop.patch({ still: true })) show(st, '“' + pick(SAID.patch) + '”') }, no || (wallet() < h.fixCost() ? 'You are short' : ''))
    if (on()) item('S', 'Service', money(price(due)), due.late || due.left <= 0 ? 'Filters, plugs, oil. It pulls like it should again' : 'Not needed for ' + ceil(due.left / 60) + ' min of driving', () => { if (service(slip.total)) show(st, '“She sounds like a car again.”') }, wallet() < price(due) ? 'You are ' + money(price(due) - wallet()) + ' short' : '')
    const total = slip.total, tips = el('div', 'fc-tips'), top = el('div', 'fc-top')
    top.append(pump)
    tips.append(el('span', '', visit.tipped ? st.attendant + ' has had something from you.' : 'Something for ' + st.attendant + '?'))
    if (!visit.tipped) for (const r of TIPS) { const b = button(money(r), () => show(st, tip(st, r))); b.disabled = wallet() < r; tips.append(b) }
    if (total) {
      const s = el('div', 'fc-slip')
      for (const l of slip.lines) { const r = el('p'); r.append(el('span', '', l.label), el('b', '', money(l.rand))); s.append(r) }
      const r = el('p', 'sum')
      r.append(el('span', '', 'On the slip'), el('b', '', money(total)))
      s.append(r)
      top.append(s)
    }
    const main = button(total ? 'Pay ' + money(total) + ' and go' : 'Back to the car', () => { h.closePanel(); settle() }, 'rw-main'), run = button('Drive off without paying', () => bolt(st), 'fc-bolt')
    run.append(h.tags([['risk', '★'], ['', 'They will not serve you here for a day']]))
    const n = fuel.tips(st.id)
    h.panel(where(st), [status, top, el('p', 'fc-said', said || st.attendant + ': “' + pick(fuel.regular(st.id) ? SAID.regular : SAID.hello) + '”'), list, tips,
      el('p', 'rw-none', fuel.regular(st.id) ? 'They know you here: you go to the front of any queue, and every fourth good tip brings you some news.' : n ? 'Good tips here: ' + n + ' of ' + TIP_REGULAR + '. After that they wave you past the queue.' : 'Ten rand or more is a good tip. They remember the car.'), main, ...(total ? [run] : [])])
    h.board = 'forecourt'
    card = st
  }
  const up = () => !h.$('panel').hidden && h.board === 'forecourt' // whether the card is on the screen
  const price = (due) => round((due.cost * (1 - cutOf(h.repairCut()))) / 10) * 10
  function service(owing = 0) {
    const cost = price(fuel.service(v()))
    if (h.wallet.cash - owing < cost || !h.charge(cost, 'Service', 'repairs')) return false
    fuel.serviced(v())
    h.deeds.add('service')
    return true
  }
  // Closing the card with Esc is paying as well: only the button at the bottom is not.
  function settle() {
    clearInterval(ticking)
    const due = slip.total
    card = null
    slip.clear()
    if (due) h.charge(min(due, h.wallet.cash), 'At the pump', 'fuel')
  }
  function bolt(st) {
    slip.clear()
    settle()
    h.closePanel()
    const stars = fuel.stole(st.id)
    h.filed('fuel-theft')
    h.raiseChase(stars, max(stars, floor(h.chase.heat)))
    h.say('“HEY! That comes out of my pay!” ' + st.attendant + ' has your number plate, and so has ' + h.KSS, 5, { level: 'alarm' })
    visit = { st, tipped: true, asked: true }
  }

  // ---- the jerry can --------------------------------------------------------------------------------------------------------
  function can() {
    const inv = h.nightOut?.inv
    if (!inv?.has('jerry')) return false
    if (!on()) h.say('Nothing here needs it. Fuel is off: menu, Driving', 4)
    else if (electric(v())) h.say('It has no filler cap. It has an opinion about petrol', 4)
    else if (car.speed > 1) h.say('Stand still first. It is petrol', 3)
    else if (room() < 3) h.say('The tank is nearly full. Keep it for a bad day', 3)
    else {
      inv.remove('jerry', 1)
      fuel.fill(v(), CAN.litres)
      for (const k in warned) delete warned[k]
      h.say('Ten litres in, half a litre on your shoes. That is about ' + round(fuel.range(v())) + ' km', 4)
    }
    return true
  }

  // ---- the gauge ---------------------------------------------------------------------------------------------------------------
  const word = h.$('fuel-word'), box = h.$('fuel-box'), needle = h.$('fuel'), warned = {}
  function gauge() {
    const hide = !on()
    h.setHidden('fuelWord', word, hide)
    h.setHidden('fuelBox', box, hide)
    if (hide) return
    const s = fuel.share(v()), d = fuel.service(v())
    h.setScaleX('fuel', needle, s)
    h.setCls('fuelCls', needle, s <= RESERVE ? 'low' : s <= LOW ? 'mid' : '')
    h.setText('fuelText', word, s <= 0 ? 'Fuel: empty' : s <= RESERVE ? 'Fuel: ' + max(1, round(fuel.range(v()))) + ' km left' : d.left <= 0 ? 'Fuel  ·  service' + (d.off ? ' −' + round(d.off * 100) + '%' : '') : 'Fuel')
    h.setCls('fuelWordCls', word, s <= RESERVE || d.left <= 0 ? 'says' + (s <= RESERVE ? ' low' : '') : '')
  }
  let marksNow = [], offered = 0
  function warn() {
    if (!on() || !h.quiet()) return
    const s = fuel.share(v()), p = s <= LOW ? nearest(1, open_)[0] : null, inv = h.nightOut?.inv
    const first = (id, text, seconds) => { if (warned[id]) return false; warned[id] = 1; h.say(text, seconds, { level: id === 'dry' ? 'alarm' : 'story', key: 'fuel' }); return true }
    if (s <= 0) {
      if (inv?.has('jerry') && !electric(v()) && !offered && car.speed < 12) { offered = 1; prompts.ask({ id: 'can', who: 'The boot', text: 'The tank is dry, and there are ten litres in the boot.', seconds: 14, options: [{ label: 'Stop and pour it in', side: 'hustle', can: () => car.speed <= 1, fn: () => { can() } }, { label: 'Not here', side: 'duty', fn: () => {} }] }) }
      return void first('dry', 'The tank is dry. It still crawls at forty' + (p ? '. ' + p.name + ' is ' + metres(p.d) + ' away, the green dot on the map' : ''), 7)
    }
    offered = 0
    if (s <= RESERVE) return void first('light', 'The petrol light is on: about ' + max(1, round(fuel.range(v()))) + ' km' + (p ? '. ' + p.name + ', ' + metres(p.d) + ', ' + perUnit(p.price) : ''), 6)
    if (s <= LOW && !h.deeds.count('fuel-low')) { h.deeds.add('fuel-low'); first('low', 'A quarter of a tank left. The green dots are filling stations: stop at a pump and somebody comes. Too much bother? Menu, Driving, Fuel', 9) }
  }
  // The day before the price moves, once, by phone.
  let texted = -1
  function paper() {
    const n = nextPrice(h.calendar.date)
    if (n.days !== 1 || texted === h.calendar.day || !on() || electric(v())) return
    texted = h.calendar.day
    h.cases.text('Radio Gogga', 'Petrol goes ' + (n.up ? 'UP' : 'down') + ' tomorrow: R' + priceOn(h.calendar.date).toFixed(2) + ' today, R' + n.price.toFixed(2) + ' from midnight. ' + (n.up ? 'Tonight the whole province stands in a queue. Do not join us.' : 'Put in a splash tonight and the rest tomorrow. You did not hear it from a petrol company.'))
  }

  // ---- the hooks -----------------------------------------------------------------------------------------------------------------
  const effect = (h.env.fuel = { acc: 1, top: Infinity, boost: true })
  let near = null, lastX = car.x, lastZ = car.z
  function frame(dt) {
    const mode = hold()
    fuel.burn(v(), dt, { gas: car.gas ?? 0, speed: car.speed, boost: !!car.fire, metres: min(40, hypot(car.x - lastX, car.z - lastZ)), hold: h.travelling || h.bust ? 'free' : mode })
    lastX = car.x; lastZ = car.z
    Object.assign(effect, h.borrowed ? { acc: 1, top: Infinity, boost: true } : fuel.drive(v(), { hold: mode }))
    if (card && !up()) settle()
    if (tipLater && (tipLater.t -= dt) <= 0) { askTip(tipLater.st); tipLater = null }
    if (again > 0 && (again -= dt) <= 0 && visit) {
      const d = hypot(visit.st.x - car.x, visit.st.z - car.z)
      if (abs(car.speed) < 2 && (d < REACH || (d < 90 && barriers.blocks(car.x, car.z, 25).some((b) => b.kind === 'fuel')))) greet(visit.st)
    }
    if (pin && h.now > pin.until) pin = null
    if ((look += dt) < 0.4) return
    look = 0
    gauge()
    near = nearest(3)
    const at = near[0]
    if (at && at.d < 260) { paint(at.st); standBy(at.st); queueUp(at.st, queueAt(h.calendar.date, h.calendar.hour, at.id)) } else if (lined) queueUp(null, 0)
    if (visit && hypot(visit.st.x - car.x, visit.st.z - car.z) > LEAVE + 30) visit = null
    still = car.speed < 1 && h.quiet() ? still + 0.4 : 0
    if (still >= 0.8 && !visit?.asked) { const st = here(); if (st) stopped(st) }
    if (h.played > 40 && h.quiet()) {
      if (fuel.fresh) { fuel.told(); h.say('New on the road: petrol, attendants and a service now and then. For you it is off. Menu, Driving, Fuel, when you want it', 9, { level: 'story' }) }
      paper()
    }
    warn()
  }
  const setMode = () => { fuel.set(MODES[(MODES.indexOf(fuel.mode) + 1) % MODES.length]); gauge() }
  // The list of the nearest, for the Kasi page.
  function rows(n) {
    return nearest(n).map((p) => {
      const b = button('', () => guide(p), 'ws-place'), q = fuel.regular(p.id) ? 0 : queueAt(h.calendar.date, h.calendar.hour, p.id), bar = fuel.barred(p.id)
      b.append(el('strong', '', p.name), el('small', '', bar ? 'You owe them. ' + ceil(bar) + ' h' : !p.open ? 'Dark: no power' : [perUnit(p.price), p.how === 'generator' && 'on the generator', q && q + ' cars waiting', fuel.regular(p.id) && 'they know you'].filter(Boolean).join('  ·  ')), el('b', '', metres(p.d)))
      return b
    })
  }
  function section(redraw) {
    const out = [], status = el('div', 'rw-status'), d = fuel.service(v()), n = nextPrice(h.calendar.date), now = priceOn(h.calendar.date)
    const modes = el('div', 'rw-sorts')
    for (const m of ['easy', 'real', 'off']) { const b = button(MODE_NAME[m], () => { fuel.set(m); gauge(); redraw() }, m === fuel.mode ? 'rw-tab active' : 'rw-tab'); b.setAttribute('aria-pressed', String(m === fuel.mode)); modes.append(b) }
    if (on()) {
      status.append(h.chip(electric(v()) ? 'Battery' : 'Tank', amount(fuel.litres(v())) + ' of ' + tankOf(v())), h.chip('About', round(fuel.range(v())) + ' km'), h.chip('Petrol today', 'R' + now.toFixed(2)), h.chip(n.days === 1 ? 'Tomorrow' : 'In ' + n.days + ' days', (n.up ? 'up to R' : 'down to R') + n.price.toFixed(2)))
      out.push(status)
    }
    out.push(modes, el('p', '', fuel.mode === 'off' ? 'Off: the car never needs a drop, and never a service.' : 'A full tank is ' + MINUTES[fuel.mode] + ' minutes of ordinary driving, half of that flat out. Races, the story and other people’s cars use nothing, and a job never leaves you dry. Empty, the car still crawls at forty.'))
    if (on()) {
      const row = el('div', 'rw-line'), at = serviceHere()
      row.append(el('span', '', 'Service'), el('b', '', d.late ? 'Overdue' : d.left <= 0 ? 'Due now' : 'In ' + ceil(d.left / 60) + ' min of driving'), el('small', '', d.off ? 'The engine is ' + round(d.off * 100) + '% down on power. ' + money(price(d)) + ' at any pump or workshop' : money(price(d)) + ' at any pump or workshop. Late costs 3% power every 15 minutes, 12% at the most'))
      row.classList.toggle('order', d.left <= 0)
      out.push(el('h3', 'rw-sec', 'This car'), row)
      if (at) { const b = button('Service it here  ·  ' + money(price(d)), () => { if (service()) redraw() }); b.disabled = h.wallet.cash < price(d); out.push(b) }
    }
    out.push(el('h3', 'rw-sec', 'Nearest pumps'), ...rows(6))
    return out
  }
  const serviceHere = () => on() && !h.job && car.speed < 1 && !h.features.get('workshop').near()?.hide && !!h.features.get('workshop').near()
  const ring = { x: 0, z: 0, colour: COLOUR, r: 4.5, edge: true, map: false }
  return {
    fuel, nearest, open: show, section, serviceHere, frame,
    item(event) { return event === 'jerry' ? can() : null },
    began() { prompts.close('pump'); prompts.close('tip'); again = 0; tipLater = null },
    landed() { prompts.close('pump'); prompts.close('tip'); lastX = car.x; lastZ = car.z; visit = null; shown = shown && ' ' },
    people: () => (near?.[0]?.d < 200 && near[0].open ? spots : null),
    marks() {
      marksNow.length = 0
      if (!near) return marksNow
      for (const p of near) if (p.d < 1400) marksNow.push({ x: p.x, z: p.z, colour: p.open ? COLOUR : DARK, r: 3.4, edge: false, map: false })
      if (on() && fuel.share(v()) <= LOW && !h.job) { const p = near.find((q) => q.open && !fuel.barred(q.id)) ?? nearest(1, open_)[0]; if (p) { ring.x = p.x; ring.z = p.z; marksNow.push(ring) } }
      if (pin) marksNow.push({ x: pin.x, z: pin.z, colour: ALARM, r: 5, edge: true })
      return marksNow
    },
    map(g, { X, Y }) {
      for (const p of barriers.stations) { const st = brand(p); g.fillStyle = how(st) === 'dark' ? DARK : COLOUR; g.fillRect(X(p.x) - 1, Y(-p.z) - 1, 2.2, 2.2) }
      const p = nearest(1, open_)[0]
      if (!p) return
      g.font = '700 13px Space, sans-serif'
      g.lineWidth = 4
      g.strokeStyle = '#061020'
      g.fillStyle = COLOUR
      const x = X(p.x), y = Y(-p.z)
      g.fillRect(x - 4, y - 4, 8, 8)
      const text = p.name + '  R' + p.price.toFixed(2)
      g.strokeText(text, x - 8 - g.measureText(text).width, y - 6)
      g.fillText(text, x - 8 - g.measureText(text).width, y - 6)
    },
    find(q) {
      if (q && !['petrol', 'fuel', 'pump', 'garage', 'filling station', 'charge'].some((w) => w.startsWith(q)) && !['shesha', 'hamba', 'goldwave'].some((w) => q.startsWith(w) || (q.length > 2 && w.startsWith(q)))) return null
      return nearest(q ? 6 : 1, (st) => !q || !['shesha', 'hamba', 'goldwave'].some((w) => q.length > 2 && w.startsWith(q)) || st.brand.toLowerCase().startsWith(q)).map((p) => ({ name: p.name, x: p.x, z: p.z, note: 'Petrol  ·  ' + (p.open ? perUnit(p.price) : 'dark') + '  ·  ' + metres(p.d) }))
    },
    menu({ setting, action }) {
      const p = nearest(1, open_)[0]
      return [
        { group: 'Driving', rows: [setting('Fuel and service', MODE_NAME[fuel.mode] + (on() ? '  ·  ' + round(fuel.share(v()) * 100) + '%' : ''), setMode)] },
        { group: 'Services', rows: p ? [action('Nearest petrol', perUnit(p.price) + '  ·  ' + metres(p.d), () => guide(p))] : [] },
      ]
    },
    save: () => { if (card && !up()) settle(); fuel.save() },
    dispose() {
      settle()
      fuel.save()
      queueUp(null, 0)
      h.env.fuel = null
      if (board) { h.scene.remove(board); board.geometry.dispose(); board.material.map.dispose(); board.material.dispose() }
    },
  }
}
