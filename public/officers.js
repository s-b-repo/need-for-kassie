// The officers of kssfaces.js in the open city: who has come, said once; what they say at a bust and when they are taken
// out; the ring round their dot on the small map; what they ask for a cooldrink; and their page in the Papers.
import { createFaces, fullName, nameOf, FROM } from './kssfaces.js'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const CAR = { patrol: 'Patrol car', kestrel: 'Kestrel, unmarked', tactical: 'Tactical unit', rhino: 'Rhino' }

export function createOfficers(h) {
  if (h.mission) return null
  const { chase, car, el } = h, faces = createFaces(h.storage, { random: h.random })
  const hours = () => h.calendar.total
  let lookIn = 0, hello = null

  function look(dt) {
    if (chase.heat < 1) { if (chase.heat <= 0) { faces.over(); hello = null } return }
    const came = faces.join(chase.units, Math.floor(chase.heat), hours(), dt)
    if (came) hello = came
    // A name means something when the car is there to see.
    if (hello && chase.seen && Math.hypot(hello.unit.car.x - car.x, hello.unit.car.z - car.z) < (hello.face.quiet ? 45 : 130)) {
      const { face } = hello
      hello = null
      h.say(nameOf(face) + ' is ' + face.come, 4, { key: 'officer', level: 'story' })
    }
    for (const w of chase.wrecks) if (!w.faced) {
      w.faced = true
      const n = w.byPlayer && faces.wrecked(w.unit, hours())
      if (n) h.say(nameOf(n.face) + ': ' + n.face.lose + (n.desk ? '  ·  Off the road, to a desk' : '  ·  On leave for two days') + (n.paid ? '  ·  Paid back: double bounty' : ''), 6, { key: 'officer', level: 'story' })
    }
  }
  function page() {
    const box = el('div', 'rw-officers'), list = faces.list(hours())
    const known = list.filter((o) => o.met), looks = h.features.get('manhunt')?.description
    box.append(el('p', '', known.length ? 'You have met ' + known.length + ' of ' + list.length + '. Whoever takes you in comes back keener. Whoever you wreck goes on leave, and after the third time to a desk.' : 'Nobody has an eye on you yet. From ' + FROM + ' stars somebody with a name joins the chase.'))
    if (looks) box.append(el('p', 'look', 'Every patrol is looking for this car: ' + looks))
    for (const o of known.concat(list.filter((x) => !x.met))) {
      const row = el('div', o.met ? 'officer' : 'officer unmet'), pips = el('span', 'pips')
      if (!o.met) { row.append(el('b', '', 'Somebody you have not met'), el('small', '', CAR[o.kind])); box.append(row); continue }
      pips.setAttribute('aria-label', 'Rivalry ' + o.grudge + ' of 5')
      for (let i = 0; i < 5; i++) pips.append(el('i', i < o.grudge ? 'on' : ''))
      const day = DAYS[(h.calendar.weekday + Math.max(0, Math.floor(o.until / 24) - h.calendar.day)) % 7]
      const where = o.where === 'desk' ? 'At a desk, answering the phone' : o.where === 'leave' ? 'On leave until ' + day : CAR[o.kind] + (o.rank ? ', promoted' : '')
      row.append(el('b', '', fullName(o.face)), pips, el('span', 'where ' + o.where, where), el('span', 'count', 'Caught you ' + o.wins + '  ·  Wrecked ' + o.losses), el('small', '', o.face.about + (o.owes ? ' Pay this one back for double bounty.' : '')))
      box.append(row)
    }
    return [box]
  }
  return {
    faces,
    frame(dt) { if ((lookIn += dt) >= 0.25) { look(lookIn); lookIn = 0 } },
    noted(name) {
      if (name !== 'busted') return
      const n = faces.caught(chase.units, car)
      if (n) h.say(nameOf(n.face) + ': ' + n.face.win + (n.promoted ? '  ·  Promoted for it: a faster car next time' : ''), 6, { key: 'officer', level: 'story' })
    },
    tune(what, value, detail) {
      if (what === 'bounty') return value * faces.bounty(detail?.unit)
      if (what === 'bribe') return value * faces.bribe(detail?.unit)
      if (what === 'block') return value * faces.block
      if (what === 'dispatcher') { const f = faces.desk(hours()); return f ? nameOf(f) + ', at the dispatcher’s desk now' : value }
    },
    radar(g, { scale }) {
      const now = faces.now
      if (!now || !(chase.heat > 0) || now.unit.veil >= 1) return
      g.globalAlpha = 1 - (now.unit.veil ?? 0)
      g.beginPath(); g.arc(now.unit.car.x, now.unit.car.z, 9 / scale, 0, 7)
      g.lineWidth = 2.2 / scale; g.strokeStyle = '#ffd23f'; g.stroke()
      g.globalAlpha = 1
    },
    papers: () => [{ tab: 'KSS', part: 'Officers', at: 36, body: page }],
  }
}
