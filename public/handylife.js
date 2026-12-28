// The small things that pay off, on the street (handy.js has the rules):
//   a slim jim            six seconds beside a parked car, with everybody who is looking counted out loud
//   a signal jammer       ten seconds without a KSS radio, and a recovery firm that has lost him
//   a minister's dossier  sold on the spot, or kept: for a network, for the docket, or for the captain
//   the people at the robots   what a vendor sells goes in the pocket, and a washed car is clean
//   a good name           a patrol that has heard of him lets a small thing go
import * as THREE from './three.module.min.js'
import { JIM, JAM, DOSSIER, FROM_ROBOT, createJim, createDossiers, lenient, looking, price } from './handy.js'
import { ITEMS } from './inventory.js'
import { blueside, SUSPICION } from './blueside.js'

const { hypot, max, ceil, floor, round } = Math
const ALARM = 9 // seconds a car screams
// Lines the pavement already has a voice for (reactions.js, crimes.js).
const SAW = ['I am writing down that number plate', 'You saw it! You SAW it!', 'This is evidence AND content', 'Must I come there?']

export function createHandyLife(h) {
  const { car, chase, docket, city, money, tools, walkers, random } = h
  const dossiers = createDossiers(h.storage), jim = createJim({ random })
  if (h.mission) return { dossiers }
  const pockets = () => h.nightOut?.inv
  // The orange lights of a car whose alarm goes: made once, put on whichever car it is.
  const paint = new THREE.MeshBasicMaterial({ color: 0xff8a1e, toneMapped: false }), box = new THREE.BoxGeometry(0.22, 0.14, 0.08)
  const lamps = new THREE.Group()
  for (const [x, z] of [[-0.72, -2.1], [0.72, -2.1], [-0.72, 2.1], [0.72, 2.1]]) { const m = new THREE.Mesh(box, paint); m.position.set(x, 0.72, z); lamps.add(m) }
  lamps.visible = false
  h.scene.add(lamps)
  let peek = 0, eyes = 0, beside = null, told = '', alarm = 0, hoot = 0, look = 0, asked = null

  // ---- the slim jim ------------------------------------------------------------------------------------------------
  // Everybody who can see him at it: people on their feet, a marshal, a patrol.
  function watchers(reach) {
    const out = []
    const sees = (x, z, far) => hypot(x - car.x, z - car.z) < far && !city.blocked(x, z, car.x, car.z)
    for (const p of walkers.people) if (p.state === 'up' && !p.gone && sees(p.x, p.z, reach)) out.push(p)
    for (let i = 0; i < h.traffic.n; i++) if (h.traffic.kind[i] === 5 && sees(h.traffic.x[i], h.traffic.z[i], 90)) out.push({ kss: true })
    return out
  }
  function unlock() {
    if (!h.quiet()) return h.sayNow('Not now', 2)
    beside = h.parkedBy()
    if (!beside) return h.sayNow('No parked car alongside', 2)
    if (!jim.begin(beside.key)) return h.sayNow('You have been in that one', 3)
    peek = 1
    told = ''
  }
  function working(dt) {
    if ((peek += dt) > 0.3) {
      peek = 0
      eyes = watchers(JIM.eyes).length
      beside = car.speed < 0.8 ? h.parkedBy() : null
    }
    const at = beside, r = jim.frame(dt, at?.key ?? null, h.played)
    if (!r) {
      const line = 'Opening it  ·  ' + ceil(JIM.hold - jim.on.t) + ' s  ·  ' + looking(eyes)
      if (line !== told) h.say(told = line, 1.6, { key: 'jim', level: 'alarm' })
      return
    }
    if (r.left) return h.say('You drove off. The door stays shut', 3, { key: 'jim' })
    if (r.alarm) {
      pockets()?.remove('slimjim', 1)
      lamps.position.set(at.x, at.y, at.z)
      lamps.rotation.y = -at.h
      alarm = ALARM
      hoot = 0
      h.say('The alarm! The slim jim stays in the door', 4, { key: 'jim', level: 'alarm' })
    } else if (r.thing && pockets()?.add(r.thing, 1, h.build.vehicle)) h.say(ITEMS[r.thing].name + ', on the back seat. In your pocket now', 4, { key: 'jim' })
    else h.pay(r.cash ?? JIM.cash[0], 'Out of a parked car', 'street')
    const saw = watchers(r.alarm ? JIM.far : JIM.eyes)
    if (!saw.length) return
    // Somebody phones it in, and one of them says so.
    const who = saw.filter((p) => !p.kss).sort((a, b) => hypot(a.x - car.x, a.z - car.z) - hypot(b.x - car.x, b.z - car.z))[0]
    if (who) h.streetTalk.say(who, SAW[floor(random() * SAW.length)], '', 'angry')
    h.filed('law:break-in-tools')
    h.raiseChase(JIM.stars, JIM.stars)
    h.say(saw.some((p) => p.kss) ? 'A patrol saw that' : 'Somebody saw that, and phoned it in', 4, { level: 'alarm' })
  }
  function screaming(dt) {
    alarm -= dt
    lamps.visible = alarm > 0 && (alarm * 2.2) % 1 < 0.55
    if ((hoot -= dt) > 0 || alarm < 0.6) return
    hoot = 0.62
    h.stage.play('horn-car', max(0.15, 0.7 - hypot(lamps.position.x - car.x, lamps.position.z - car.z) / 120), 1.12)
  }

  // ---- the jammer --------------------------------------------------------------------------------------------------
  function jam() {
    chase.jammed = max(chase.jammed, JAM.radio)
    const firm = chase.unhook(JAM.firm)
    h.say('Their radio is dead for ' + JAM.radio + ' seconds' + (firm ? '. The recovery firm has lost you' : ''), 4, { level: 'alarm' })
  }

  // ---- a minister's dossier ----------------------------------------------------------------------------------------
  // Whoever trusts him most pays the most for it; somebody who wants him dead does not come to the table.
  const buyer = () => h.nets.list.filter((n) => n.standing > -30).sort((a, b) => b.standing - a.standing || b.influence - a.influence)[0] ?? null
  function keep(o) {
    if (!asked) return
    if (!pockets()?.add('dossier', 1, h.build.vehicle)) return asked.sell()
    asked = null
    dossiers.keep(o)
    return 'In your pocket. I opens your pockets'
  }
  function desk() {
    const inv = pockets()
    dossiers.fit(inv.count('dossier'))
    // One from a save that has lost its papers is an ordinary one.
    while (dossiers.list.length < inv.count('dossier')) dossiers.keep({ amount: ITEMS.dossier.buy, title: 'A minister' })
    const [best] = dossiers.list, least = dossiers.list.at(-1), n = dossiers.list.length, net = buyer(), side = blueside
    if (!best) return
    const out = (dearest) => { h.closePanel(); inv.remove('dossier', 1); return dossiers.take(dearest) }
    const row = (key, title, small, fn, off = false) => {
      const b = h.button('', fn)
      b.dataset.key = key
      b.disabled = off
      b.append(h.el('strong', '', title), h.el('small', '', small))
      return b
    }
    const lighter = docket.level > (docket.marked ?? 0)
    h.panel('The dossier', [
      h.el('p', '', best.title + (n > 1 ? ', and ' + (n - 1) + ' more in your pocket' : '') + '. Sealed, stamped and not yours. If a search finds it, it is a charge and it is gone.'),
      row('1', 'The papers  ·  ' + money(price(best, 'papers')), 'They print the parts with pictures. No questions.', () => { h.pay(price(out(true), 'papers'), 'Minister dossier, to the papers', 'contracts') }),
      net && row('2', net.name + '  ·  ' + money(price(best, 'network')), 'They pay more and they will remember it.' + (side.joined ? ' So will the captain: suspicion +' + SUSPICION.network + '.' : ''), () => {
        h.pay(price(out(true), 'network'), 'Minister dossier, to ' + net.name, 'crews')
        h.netNews(h.nets.note('cargo', { network: net.id }))
        if (side.joined) h.features.get('kss')?.heardOf?.('network')
      }),
      row('3', 'One phone call about the docket', lighter ? 'You read them a page of it, and one level comes off: you are ' + docket.title + '.' + (n > 1 ? ' It costs you ' + least.title + '.' : '')
        : docket.level ? 'There is a shooting on it. Nobody can make that go away.' : 'There is nothing on it.', () => { out(false); docket.drop(); h.say('The docket got thinner. Now: ' + docket.title, 5, { level: 'story' }) }, !lighter),
      side.joined && row('4', 'Hand it to the captain', 'No money. She wonders about you a little less: suspicion −' + -SUSPICION.dossier + ', and it is at ' + side.suspicion + '.', () => {
        out(false)
        side.suspect('dossier', { played: h.played })
        h.say('She looks at the seal, and then at you. KSS suspicion ' + side.suspicion + ' of 100', 5, { level: 'story' })
      }, !side.suspicion),
      h.button('Keep it', h.closePanel, 'rw-main'),
    ].filter(Boolean))
    h.board = 'dossier'
  }

  // What the pocket panel says about a thing as it stands now.
  tools.hint = (id) => {
    if (id === 'slimjim') {
      const p = tools.parked && h.parkedBy()
      return !p ? '' : jim.done(p.key) ? 'You have been in the car beside you.' : 'A parked car beside you, and ' + looking(watchers(JIM.eyes).length) + '.'
    }
    if (id === 'dossier') { const [d] = dossiers.list; return d ? d.title + '  ·  ' + money(price(d, 'papers')) + ' from the papers.' : '' }
    return ''
  }
  // A thing is explained the first time it could be used.
  const shown = new Set()
  function explain() {
    if (shown.has('jim') || !tools.parked || !h.quiet() || !pockets()?.has('slimjim') || jim.done(h.parkedBy()?.key)) return
    shown.add('jim')
    h.say('A parked car beside you, and a slim jim in your pocket (I)', 5)
  }

  return {
    dossiers, jim, desk,
    frame(dt) {
      if (jim.on) working(dt)
      if (alarm > 0) screaming(dt)
      if ((look += dt) < 0.5) return
      look = 0
      tools.parked = car.speed < 0.8 && !!h.parkedBy()
      tools.tracked = chase.heat >= 1
      // The question went away without an answer (a race, a bust): the money is his all the same.
      if (asked && h.now > asked.until) asked.sell()
      if (tools.parked) explain()
    },
    heard(name, d) {
      if (name !== 'robot-thanks') return
      if (d.kind === 'washer') return h.mesh?.userData.dirt?.(0)
      const id = FROM_ROBOT[d.item]
      if (!id) return
      const room = pockets()?.add(id, 1, h.build.vehicle)
      h.say(room ? ITEMS[id].name + '  ·  in your pocket (I)' : ITEMS[id].name + '  ·  no room, so you ate it on the spot', 4)
    },
    item(event) {
      if (event === 'unlock') unlock()
      else if (event === 'jam') jam()
      else if (event === 'dossier') desk()
      else return false
      return true
    },
    dossier(o, sell) {
      const inv = pockets()
      dossiers.fit(inv?.count('dossier') ?? 0)
      if (!inv?.fits('dossier', 1, h.build.vehicle)) return false
      const once = () => { if (asked) { asked = null; sell() } }
      asked = { sell: once, until: h.now + DOSSIER.seconds + 20 }
      const ok = h.prompts.ask({ id: 'dossier', who: 'The dossier', text: o.title + '. The papers will give you ' + money(o.amount) + ' for it now.', seconds: DOSSIER.seconds, urgent: true, colour: '#ffcf3a', pass: once, options: [
        { label: 'Sell it now', note: money(o.amount), side: 'hustle', fn: once },
        { label: 'Keep it', note: 'for a network, or for the docket', side: 'chaos', fn: () => keep(o) },
      ] })
      if (!ok) asked = null
      return ok
    },
    tune: (what, value) => (what === 'lenient' ? max(value, lenient(h.crimes.state.rank)) : undefined),
    menu() {
      const { rank, title } = h.crimes.state
      return rank ? [{ group: 'status', rows: [h.chip('On the street', title + '  ·  ' + round(lenient(rank) * 100) + '% of small offences let go')] }] : []
    },
    // The page goes away with the question still open: the money is his, and the question is over with it.
    save() { if (asked && document.hidden) { h.prompts.close('dossier'); asked.sell() } },
    dispose() {
      if (asked) asked.sell()
      tools.hint = null
      h.scene.remove(lamps)
      box.dispose()
      paint.dispose()
    },
  }
}
