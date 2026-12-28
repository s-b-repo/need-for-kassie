// The case against him in the open city: the board in the Papers, where the friend who was turned sends the KSS, what takes
// a pin down, and the raid at five in the morning when the board is full. The evidence is in investigation.js, the tail and
// the phone in casework.js.
//
//   life.inv       the investigation         life.read()    he has a look at the board
//   life.raid      'none' | 'signed' | 'warned' | 'on'
import { KINDS, PINS, BIG } from './investigation.js'
import { HOUR } from './worldclock.js'

const { max, min, hypot, sin, cos, floor, ceil } = Math
export const DAWN = 5, WARN = 90, RING = 400, UNITS = 3 // the hour, seconds of warning, metres of the cordon, cars at the door
export const BURNER = 400, WAITING = 150, SAT = 600 // rand; metres from the place he named; seconds they sit at a decoy
const RED = '#ff7261'

export function createCaseLife(h) {
  if (h.mission || h.trial) return null
  const { el, button, money, car, chase, calendar, city } = h, inv = h.cases.inv
  const day = () => calendar.day

  // ---- what takes a pin down -----------------------------------------------------------------------------------------
  const OFF = { car: 'The car no longer looks like the one on their board', plates: 'The number on their board belongs to nobody now', shells: 'A day without the pistol. That corner of their board gets dusty', money: 'A quiet day for your wallet. The bank slips on their board get old', hideouts: 'Two days in no hideout. They have stopped watching the ramps' }
  const tell = (list) => list.forEach((k, i) => h.schedule(() => h.say(OFF[k], 5, { level: 'story' }), 1500 + i * 5500))
  let mornings = day()
  function second() {
    tell(inv.look({ vehicle: h.build.vehicle, paint: h.build.paint, plate: h.plate() }, day()))
    if (day() !== mornings) { mornings = day(); tell(inv.morning(mornings, { armed: !!h.guns.gun?.owned })) }
    if (car.hidden) inv.laid(day())
  }
  function burner() {
    if (!h.charge(BURNER, 'Another phone', 'goods')) return
    const who = inv.burner()
    h.deeds.add('burner-phone')
    h.cases.phone?.refresh?.()
    h.say(who ? 'New number. Whoever was reading along on the old one has gone quiet' : 'New number. Nobody was reading along on the old one, but it is a nice ringtone', 6)
    h.features.get('papers').open('The case')
  }

  // ---- what he told them ---------------------------------------------------------------------------------------------
  let spots = [] // { kind: 'ambush' | 'decoy', x, z, name, left, units, until }
  const drop = (s) => { for (const u of s.units) u.remove(); s.units = []; spots = spots.filter((x) => x !== s) }
  function street(x, z, reach = 220) { return city.nearestRoad(x, z, reach, (e) => !e.dead && e.kind >= 3 && e.kind <= 6 && !e.lift && !(e.flags & (h.F.bridge | h.F.tunnel | h.F.link))) }
  function post(s, n, siren = false) {
    const r = street(s.x, s.z)
    if (!r) return
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1, off = r.e.width / 2 - 0.4, on = (i - (n - 1) / 2) * 9
      s.units.push(h.actors.add({ id: 'case-' + s.kind + '-' + i + '-' + floor(h.now * 10), name: 'KSS', vehicle: 5, build: { ...h.stock, vehicle: 5, paint: 7, glow: 0 }, x: r.x + cos(r.h) * off * side + sin(r.h) * on, z: r.z + sin(r.h) * off * side - cos(r.h) * on, h: r.h, siren, lights: siren, colour: s.kind === 'decoy' ? '#7fb2ff' : null }))
    }
  }
  function named(about) {
    // Where he hides, or the street he was in when he told them.
    if (about === 'hideouts') { const n = h.hide.nearest(car.x, car.z); if (n) return { x: n.spot.x, z: n.spot.z, name: n.spot.place } }
    return { x: car.x, z: car.z, name: h.suburbAt(car.x, car.z)?.[0] ?? 'here' }
  }
  function told(n) {
    if (n.type === 'ambush') {
      const p = named(n.about)
      spots.filter((s) => s.kind === 'ambush').forEach(drop)
      spots.push({ kind: 'ambush', ...p, left: Infinity, units: [], until: calendar.total + 24 })
      h.say('You told them the truth, and ' + p.name + ' with it. Stay away from there tonight', 6, { level: 'story' })
    } else if (n.type === 'decoy') {
      const a = h.random() * 6.283, d = 1800 + h.random() * 1600, x = car.x + sin(a) * d, z = car.z - cos(a) * d, name = h.suburbAt(x, z)?.[0] ?? 'the other side of town'
      spots.filter((s) => s.kind === 'decoy').forEach(drop)
      spots.push({ kind: 'decoy', x, z, name, left: SAT, units: [], until: Infinity })
      h.deeds.add('decoy')
      h.say('Two KSS cars have gone to sit in ' + name + ' and wait for you. Ten minutes, and nobody on your tail for eight', 6, { level: 'story' })
    } else if (n.type === 'warrant') { signed(); return true }
  }
  h.cases.listen = told
  function places(dt) {
    for (const s of [...spots]) {
      s.left -= dt
      if (s.left <= 0 || calendar.total > s.until) { drop(s); continue }
      const d = hypot(s.x - car.x, s.z - car.z)
      if (s.kind === 'decoy' && !s.units.length && d < 500) post(s, 2)
      else if (s.units.length && d > 900) { for (const u of s.units) u.remove(); s.units = [] }
      if (s.kind !== 'ambush' || h.night < 0.5 || raid.state === 'on') continue
      if (d > 700) s.away = true // he was still standing there when he said it
      if (s.away && d < WAITING && h.quiet() && chase.heat <= 0) {
        post(s, 2, true)
        const list = s.units
        s.units = []
        drop(s)
        h.schedule(() => { for (const u of list) u.remove() }, 25000)
        h.raiseChase(3, 5)
        h.say('They were waiting in ' + s.name + '. Exactly where you said you would be', 6, { level: 'alarm' })
      }
    }
  }

  // ---- the dawn raid -------------------------------------------------------------------------------------------------
  const raid = { state: inv.raid ? 'signed' : 'none', left: 0, units: [], at: null, out: false, day: null }
  const LOYAL = { 'Zee Dube': 'Sbu WAKE UP. Eleven cars went past me with no lights on. They are coming to you. GO', 'Bra Zakes': 'My brother, drive now. They filled up at the rank, all of them, and asked for your street. You have a minute.', Lerato: 'They are in the street behind the shop putting on vests. It is for you. Leave everything, just drive.', Lucky: 'SBU they coming NOW like now now not just now', 'Auntie Palesa': 'Sibusiso, get up. There are men in the yard with torches and none of them greeted me. Go out the back.' }
  function signed() {
    raid.state = 'signed'
    h.say('Somebody signed a warrant for you tonight. They like to come at five in the morning', 7, { level: 'alarm' })
  }
  function ring(on) {
    for (const u of raid.units) u.remove()
    raid.units = []
    if (!on) return
    // Three at the door and a car on each road out of there.
    const door = { kind: 'raid', x: car.x - sin(car.h) * 45, z: car.z + cos(car.h) * 45, units: raid.units }
    post(door, UNITS, true)
    const used = []
    for (let i = 0; i < 12 && used.length < (h.low ? 4 : 6); i++) {
      const a = (i / 12) * 6.283, r = street(car.x + sin(a) * RING, car.z - cos(a) * RING, 90)
      if (!r || used.some((q) => hypot(q.x - r.x, q.z - r.z) < 120)) continue
      used.push(r)
      const side = i % 2 ? 1 : -1
      raid.units.push(h.actors.add({ id: 'cordon-' + i + '-' + floor(h.now), name: 'KSS', vehicle: 5, build: { ...h.stock, vehicle: 5, paint: 7, glow: 0 }, x: r.x + cos(r.h) * r.e.width * 0.24 * side, z: r.z + sin(r.h) * r.e.width * 0.24 * side, h: r.h + 1.35, siren: true, colour: '#7fb2ff' }))
    }
  }
  function begin() {
    raid.state = 'on'
    raid.at = { x: car.x, z: car.z }
    raid.out = false
    ring(true)
    h.raiseChase(4, 6)
    h.deeds.add('raid')
    h.showCallout?.('Dawn raid', 'Cars at the door, a cordon at ' + RING + ' m. Get out and lose them', 'fire', 5)
  }
  function over(won) {
    raid.state = 'none'
    raid.day = day()
    ring(false)
    inv.raidOver()
    if (!won) return
    h.deeds.add('raid-broken')
    h.showCallout?.('Out of the net', 'They came with a full board and drive home with seven pins', 'gold', 5)
  }
  function dawn(dt) {
    const hour = h.hour
    if (raid.state === 'signed') {
      const lead = WARN / HOUR, calm = !h.job && h.quiet() && chase.heat <= 0
      if (raid.day === day() || !calm) return
      if (hour >= DAWN - lead && hour < DAWN) {
        const friend = inv.loyal[floor(h.random() * inv.loyal.length)]
        if (friend) { raid.state = 'warned'; raid.left = WARN; h.cases.text(friend, LOYAL[friend]) }
      } else if (hour >= DAWN && hour < DAWN + 0.5) begin()
    } else if (raid.state === 'warned') {
      raid.left -= dt
      const holds = h.job || h.travelling || h.mission
      if (hour < DAWN - 1 || hour >= DAWN + 1) { raid.state = 'signed'; return } // the hours were slept away: another dawn
      if (raid.left > 0) h.say('Five o’clock in ' + ceil(raid.left) + ' s  ·  drive', 1.2, { key: 'raid' })
      else if (!holds && !h.bust && hour >= DAWN) begin()
    } else if (raid.state === 'on') {
      const d = hypot(car.x - raid.at.x, car.z - raid.at.z)
      if (!raid.out && d > RING + 40) { raid.out = true; h.say('Through the cordon. Now lose them', 4) }
      if (d > RING + 500 && raid.units.length) ring(false)
      if (raid.out && chase.heat <= 0) over(true)
      else if (!raid.out && chase.heat <= 0 && !h.bust) h.raiseChase(3, 6)
    }
  }

  // ---- the page ------------------------------------------------------------------------------------------------------
  const TIP = { plates: ['tilt-a', 'A number plate, photographed twice'], car: ['tilt-b', 'A car, and a paint chip in a bag'], hideouts: ['tilt-c', 'A map with a ramp marked'], friends: ['tilt-b', 'Faces, and who phoned whom'], money: ['tilt-a', 'Slips, and what they add up to'], shells: ['tilt-c', 'Little bags with little labels'] }
  function board() {
    const wrap = el('div', 'rw-board'), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), list = inv.board
    svg.setAttribute('viewBox', '0 0 300 200')
    svg.setAttribute('preserveAspectRatio', 'none')
    svg.setAttribute('aria-hidden', 'true')
    wrap.append(svg)
    const spot = (i) => [33 + (i % 3) * 99, 20 + floor(i / 3) * 89] // on the first pin of each card
    const seen = list.map((k, i) => (k.pins ? i : -1)).filter((i) => i >= 0)
    for (let n = 1; n < seen.length; n++) {
      // Down to the second row it runs between two cards, not over what is written on them.
      const l = document.createElementNS(NS, 'polyline'), [a, b] = spot(seen[n - 1]), [c, d] = spot(seen[n]), gap = min(a, c) < 200 ? 100 : 200
      l.setAttribute('points', (b === d ? [[a, b], [c, d]] : [[a, b], [gap, b + 3], [gap, d - 3], [c, d]]).join(' '))
      svg.append(l)
    }
    for (const k of list) {
      const card = el('div', 'rw-card ' + TIP[k.id][0] + (k.pins === null ? ' blank' : k.pins ? '' : ' empty')), row = el('div', 'pins')
      for (let i = 0; i < PINS; i++) row.append(el('i', k.pins !== null && i < k.pins ? 'on' : ''))
      row.setAttribute('role', 'img')
      row.setAttribute('aria-label', k.pins === null ? 'Not known' : k.pins + ' of ' + PINS + ' pins')
      card.append(row, el('strong', '', k.name), el('p', '', k.pins === null ? 'You have not heard' : k.pins ? TIP[k.id][1] : 'Nothing there'), el('small', '', k.cure + '.'))
      wrap.append(card)
    }
    return wrap
  }
  const MOOD = ['Nobody is working on you, as far as anybody says.', 'Somebody is asking about you.', 'Somebody is asking about you, and somebody is driving behind you.', 'They have talked to your friends. One of those talked back.', 'The board is nearly full.']
  function page() {
    const out = [], chips = el('div', 'rw-status'), known = inv.board.filter((k) => k.pins !== null), stage = inv.state.stage
    chips.append(h.chip('What you know', known.length + ' of ' + KINDS.length + ' corners'), h.chip('Pins you know of', String(known.reduce((a, k) => a + k.pins, 0))), h.chip('The warrant', raid.state === 'none' ? 'Not signed' : 'Signed: five in the morning'))
    out.push(chips, el('p', raid.state === 'none' ? '' : 'rw-owing', raid.state === 'none' ? MOOD[stage] : 'They come at five. A friend who is still a friend will text you ninety seconds before. Be in a car.'), board())
    const b = button('Another phone  ·  ' + money(BURNER), burner, 'rw-pay')
    b.disabled = h.wallet.cash < BURNER
    out.push(b, el('p', '', 'A new number cuts off whoever is reading along, and the pins that came from it. It takes them about a day to turn somebody else.'))
    out.push(el('h3', 'rw-sec', 'How it works'), el('p', '', 'A corner you know nothing about stays blank. Texts and warnings fill it in, the dispatcher sees three corners at a time, and at a KSS station there is sometimes a file on a seat.'),
      el('p', '', 'A friend who asks for exact things may be asking for somebody else. The truth pins it, and somebody waits there at night. A lie sends two cars to sit in the wrong place and takes the tail off you. When all six corners are full they come at five in the morning.'))
    return out
  }

  // ---- first time ----------------------------------------------------------------------------------------------------
  function first() {
    if (inv.state.stage < 1 || !h.quiet() || h.deeds.count('case-told') || !inv.board.some((k) => k.pins !== null)) return
    h.deeds.add('case-told')
    h.say('Somebody is asking about you. What you hear goes on a page: F10, Court, The case', 8, { level: 'story' })
  }

  let tick = 0
  return {
    inv,
    get raid() { return raid.state },
    read(n) { return inv.glance(n) },
    frame(dt) {
      if ((tick += dt) >= 1) { second(); places(tick); first(); tick = 0 }
      dawn(dt)
    },
    noted(name) {
      if (name !== 'busted' || raid.state !== 'on') return
      over(false)
    },
    moved(amount, label) { if (amount <= -BIG && !/bail|fine|lawyer|court|pound/i.test(label ?? '')) inv.spent(-amount) },
    tune(what, value) {
      if (what === 'open' && raid.state !== 'none') return max(3, value)
      if (what === 'patrols' && spots.some((s) => s.kind === 'decoy')) return value * 0.4
    },
    marks: () => spots.filter((s) => s.kind === 'decoy').map((s) => ({ x: s.x, z: s.z, colour: '#7fb2ff', r: 4 })).concat(raid.state === 'on' && !raid.out ? raid.units.slice(UNITS).map((u) => ({ x: u.car.x, z: u.car.z, colour: RED, r: 4, edge: true, map: false })) : []),
    radar(g, { scale }) {
      if (raid.state !== 'on' || raid.out) return
      g.strokeStyle = RED
      g.lineWidth = 2 / scale
      g.beginPath()
      g.arc(raid.at.x, raid.at.z, RING, 0, 7)
      g.stroke()
    },
    menu: () => (raid.state === 'none' ? [] : [{ group: 'status', rows: [h.chip('Warrant', 'Five in the morning')] }]),
    papers: () => [{ tab: 'Court', part: 'The case', at: 44, body: page }],
    dispose() { for (const s of [...spots]) drop(s); ring(false); h.cases.listen = null },
  }
}
