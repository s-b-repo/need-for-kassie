// The Gantry Office, the traffic officers and the testing yard in the open city. The rules are in gantry.js and yard.js, the
// licence in cameras.js; this is where they get hold of the road.
//
//   life.office     the rules (gantry.js)     life.yard     the driving course (yardlife.js)
import { createGantry, rush, NO_LICENCE, LANE, TEST, SIGHT, SCRAPPED, RETURNED, CLEAN, DODGES, TIMES, STAMP } from './gantry.js'
import { GROUNDS } from './yard.js'
import { createYardLife } from './yardlife.js'
import { createDoors } from './lawdoors.js'
import { minutes } from './lawpapers.js'

const { max, min, floor, round } = Math
const SPOILS = ['offence', 'camera-flash', 'busted', 'red-light', 'toll-dodged', 'knocked']
const TEAL = '#5fd6c4'

export function createGantryLife(h) {
  if (h.mission || h.trial) return null
  const { el, button, money, car, chase, licence, calendar } = h
  const office = createGantry(h.storage, { random: h.random }), now = () => calendar.total
  const yard = createYardLife(h)
  const doors = createDoors(h, GROUNDS.map((y) => ({ id: y.id, name: y.name, x: y.x, z: y.z, course: y, board: 'yard' })), { yard: { name: 'Testing Yard', line: 'Licences  •  Eye test  •  Cones', foot: 'Bring a pen. The pen has been stolen', board: '#eef1e6', trim: '#1f4a3a', ink: '#1f4a3a' } })
  const suspended = () => licence.suspended(h.played)

  // ---- the gantries --------------------------------------------------------------------------------------------------
  let past = 0, gate = ''
  function under(name) {
    // He has flown past five of them: somebody stands behind this one.
    if (office.waiting && !h.job && chase.heat <= 0) { office.met(); past = 1.4; gate = name }
  }
  function owes(name, fee, dodged) {
    const r = office.missed(fee, now(), dodged)
    if (!r.added) return
    h.say(name + (dodged ? ' dodged  ·  ' : '  ·  nothing on the tag  ·  ') + money(r.added) + ' on your toll account' + (r.owed > r.added ? ', ' + money(r.owed) + ' in all' : ''), 4, { key: 'toll' })
    if (r.wait) h.schedule(() => h.say('Five gantries without paying. Somebody has noticed', 4, { key: 'toll' }), 3500)
    if (h.deeds.count('toll-owed') === 0) h.schedule(() => h.say('Unpaid tolls go on an account: three times the fee and ' + money(STAMP) + '. F10, Licence, Tolls', 7, { level: 'story' }), 6000)
    h.deeds.add('toll-owed')
  }
  function news() {
    const n = office.tick(now())
    if (!n) return
    if (n.type === 'letter') h.cases.text('The Gantry Office', n.text.replace('{owed}', money(office.owed)))
    else { h.cases.text('Kasi news', n.type === 'back' ? RETURNED : SCRAPPED); h.say(n.type === 'back' ? 'The tolls are back' : 'The tolls are scrapped. Two days, the taxi drivers say', 6, { level: 'story' }) }
  }

  // ---- without a licence ---------------------------------------------------------------------------------------------
  let cool = 20
  function stopped() {
    const n = office.stopped(), tow = n >= NO_LICENCE.third, factor = h.features.tune('bribe', 1, { unit: null }), bribe = round(NO_LICENCE.bribe * factor / 50) * 50
    cool = 150
    h.deeds.add('no-licence')
    const run = () => { h.raiseChase(2, 5); return 'He is already talking into the radio' }
    const fined = () => { const paid = h.fine(NO_LICENCE.fine, 'Fine, no licence'), owed = h.owe(NO_LICENCE.fine - paid, 'Driving without a licence'); return owed ? money(owed) + ' of it goes on your record' : 'Paid. “Leave the car here, please.” He knows you will not' }
    h.prompts.ask({ id: 'no-licence', who: 'Traffic officer', colour: TEAL, urgent: true, seconds: 14,
      text: tow ? 'Third time, my friend, and still no licence. The truck is on its way for this one.' : n === 2 ? 'You again. The computer still says suspended. The computer and I are getting tired.' : 'Licence, please. The computer says you do not have one. The computer is very sure.',
      options: [
        tow ? { label: 'Hand over the keys', note: 'the pound', side: 'duty', fn: () => { const gone = h.features.get('court')?.tow(); office.fresh(); return gone ? 'The ' + gone + ' goes to the pound. Somebody brings you another car' : fined() + '. The truck did not come' } }
          : { label: 'Pay the fine', note: money(NO_LICENCE.fine), side: 'duty', fn: fined },
        { label: bribe ? 'Something for a cooldrink' : 'This one takes nothing', note: bribe ? money(bribe) : '', side: 'hustle', can: () => bribe > 0 && h.wallet.cash >= bribe, fn: () => { if (!h.charge(bribe, 'A cooldrink, no licence', 'bribes')) return; h.filed('bribe'); return 'He looks at the sky. When he looks back you should not be there' } },
        { label: 'Drive away', side: 'chaos', fn: run },
      ], pass: run })
  }

  // ---- the testing yard ----------------------------------------------------------------------------------------------
  function atYard(p) {
    if (h.borrowed || chase.heat > 0) return
    const points = licence.points, go = (practice) => { yard.start(p.course, { practice, done: (won) => result(won, practice) }) }
    h.prompts.ask({ id: 'yard', who: 'Mr Pillay, examiner', colour: TEAL, seconds: 20,
      text: points ? 'You have ' + points + ' of 12 points. A clean round between my cones takes six away. A dirty one takes an hour of my life.' : 'Nothing on your licence. You are the first today. You may drive the cones for nothing, if you put them back.',
      options: points ? [
        { label: 'Take the test', note: money(TEST.price), side: 'heart', can: () => h.wallet.cash >= TEST.price, fn: () => { if (h.charge(TEST.price, 'Driving test, licence department', 'fines')) go(false) } },
        { label: 'Lunch money for the examiner', note: money(TEST.bribe), side: 'hustle', can: () => h.wallet.cash >= TEST.bribe, fn: buy },
        { label: 'Not today', side: 'duty', fn: () => {} },
      ] : [{ label: 'Drive the cones', side: 'heart', fn: () => { go(true) } }, { label: 'Not today', side: 'duty', fn: () => {} }] })
  }
  function buy() {
    if (!h.charge(TEST.bribe, 'Lunch for the examiner', 'bribes')) return
    if (office.exam() === 'sting') { h.filed('sting'); h.raiseChase(1); return 'He puts it in an evidence bag. “Colleague? You can come out now.”' }
    h.filed('bribe')
    return pass() + '. “Beautiful parking,” he says, without getting up'
  }
  function pass() {
    const was = suspended(), n = licence.credit(TEST.points, h.played)
    if (was && !suspended()) office.fresh()
    h.deeds.add('licence-test')
    return n + (n === 1 ? ' point' : ' points') + ' off' + (was && !suspended() ? ', and the licence is yours again' : '') + ': ' + licence.points + ' of 12'
  }
  function result(won, practice) {
    doors.again()
    if (practice) return void h.say(won ? 'Mr Pillay claps, once' : 'Mr Pillay picks up his cones and says nothing', 4)
    if (won) { const text = pass(); h.showCallout('Passed', text, 'gold', 4); return }
    h.say('Failed. Mr Pillay has filled in the whole form. The next round costs ' + money(TEST.price) + ' again', 5)
  }

  // ---- the hooks -----------------------------------------------------------------------------------------------------
  let look = 0, second = 0, sight = 5, wasOut = suspended()
  function frame(dt) {
    yard.frame()
    if (past > 0 && (past -= dt) <= 0 && !h.job && chase.heat <= 0) { h.raiseChase(2, 5); h.say('A patrol stood behind the ' + gate + ', waiting for that number plate', 5, { level: 'alarm' }) }
    if (office.lane(dt, h.busLane && car.speed > 3 && !h.job?.police, rush(h.hour, calendar.weekday))) {
      licence.ticket(LANE.fine, 0, 'In the bus lane', h.played)
      h.say('Bus lane camera, rush hour  ·  ' + money(LANE.fine), 4, { key: 'lane' })
      office.dirty()
    } else if (office.inLane > 2 && h.busLane) h.say('Bus lane. Out of it before the camera counts to six', 2, { key: 'lane' })
    if (office.clean(dt, car.speed > 4 && chase.heat <= 0 && !h.job?.racers && !yard.on) && licence.points > 0) {
      licence.credit(1, h.played)
      h.say('Thirty clean minutes: a point off early. ' + licence.points + ' of 12', 5, { level: 'story' })
    }
    cool = max(0, cool - dt)
    if ((look += dt) >= 0.4) {
      doors.frame()
      const quiet = h.quiet(), p = quiet ? doors.stood(look) : null
      if (p) atYard(p)
      const out = suspended()
      if (wasOut && !out) office.fresh()
      wasOut = out
      if (out && quiet && !cool && car.speed > 1 && car.speed < 22 && !car.hidden && !h.plates.on && h.patrolNear(38)) stopped()
      look = 0
    }
    if ((second += dt) >= 1) {
      if (!h.job && !h.travelling) news()
      if (office.wanted(now()) && chase.heat <= 0 && !h.racing() && !h.plates.on && (sight -= second) <= 0) { sight = 40; h.offence(1, 140) }
      second = 0
    }
  }

  // ---- the page ------------------------------------------------------------------------------------------------------
  const line = (left, right, small = '', cls = '') => { const r = el('div', 'rw-line' + (cls ? ' ' + cls : '')); r.append(el('span', '', left), el('b', '', right), ...(small ? [el('small', '', small)] : [])); return r }
  const meter = (share) => { const m = el('div', 'go-bar'), i = el('i'); i.style.width = round(max(0, min(1, share)) * 100) + '%'; m.append(i); return m }
  function page() {
    const out = [], chips = el('div', 'rw-status'), off = office.frozen(now()), near = doors.nearest()
    chips.append(h.chip('Toll account', office.owed ? money(office.owed) : 'Nothing'), h.chip('Gantries dodged', office.dodged + ' of ' + DODGES), h.chip('Tolls', off ? 'Off for ' + Math.ceil(off) + ' h' : 'As usual'), h.chip('Points', licence.points + ' of 12'))
    out.push(chips, el('h3', 'rw-sec', 'The Gantry Office'))
    out.push(el('p', '', off ? 'The tolls are scrapped for now. Nothing is added and nobody writes. What was owed is still in a drawer.' : 'A gantry takes its fee when the wallet has it. Fly past, or have nothing, and it goes on the account at ' + TIMES + ' times the fee and ' + money(STAMP) + '. After ' + DODGES + ' dodges a patrol waits behind the next one. From ' + money(SIGHT) + ' any unit stops you for it. Clean plates are never billed.'))
    if (office.owed) {
      const b = button('Pay all  ·  ' + money(office.owed), () => { const paid = office.pay(h.wallet); if (paid) { h.say('Gantry Office: ' + money(paid) + '. They sent a receipt and a pen', 4); h.features.get('papers').open('Tolls and test') } }, 'rw-pay')
      b.disabled = h.wallet.cash < office.owed
      out.push(b)
    }
    out.push(el('h3', 'rw-sec', 'Points off'), line('Clean driving', minutes(CLEAN - office.cleanFor) + ' to go', 'Thirty minutes without a fine, an offence or a star take a point off early, on top of the one that falls away every ten.'), meter(office.cleanFor / CLEAN))
    if (near) {
      out.push(line(near.name, money(TEST.price), 'Reverse into the dock, park between the cones, pull away on the steel plate. Six points off, and the licence back at twelve or fewer. Mr Pillay can also be paid. One in seven of him is a colleague.', 'open'),
        button('Show me the way  ·  ' + (doors.near(near) / 1000).toFixed(1) + ' km', () => { h.setGps(near.name, near.x, near.z); h.closePanel() }))
    }
    out.push(el('h3', 'rw-sec', 'Without a licence'), el('p', '', 'An officer who sees you up close asks for it: ' + money(NO_LICENCE.fine) + ', or something for a cooldrink. The third time the car goes to the pound. ' + (suspended() ? 'So far: ' + office.stops + ' of ' + NO_LICENCE.third + '.' : 'You have yours, so nobody asks.')), el('p', '', 'The bus lane is for buses. From six to nine and half past three to half past six on a working day a camera fines ' + money(LANE.fine) + ' after ' + LANE.seconds + ' seconds in it.'))
    return out
  }
  return {
    office, yard, doors, frame,
    step: (dt) => yard.step(dt),
    ended: (r) => yard.ended(r),
    heard(name, d) {
      if (SPOILS.includes(name)) office.dirty()
      if (name === 'toll-dodged' && d?.fee) { under(d.gantry); owes(d.gantry, d.fee, true) }
      else if (name === 'toll-unpaid') owes(d.gantry, d.fee, false)
    },
    tune(what, value, d) {
      if (what !== 'toll') return
      under(d?.gantry ?? 'gantry')
      return office.fee(value, now())
    },
    marks: () => doors.list.map((p) => ({ x: p.x, z: p.z, colour: TEAL, r: 4.2 })),
    map(g, { X, Y }) {
      const p = doors.nearest()
      if (!p) return
      g.font = '700 12px Space, sans-serif'
      g.lineWidth = 4
      g.strokeStyle = '#061020'
      g.fillStyle = TEAL
      g.strokeText(p.name, X(p.x) + 9, Y(-p.z) + 4)
      g.fillText(p.name, X(p.x) + 9, Y(-p.z) + 4)
    },
    papers: () => [{ tab: 'Licence', part: 'Tolls and test', at: 42, body: page }],
    save: () => office.save(),
    dispose() { yard.dispose(); doors.dispose() },
  }
}
