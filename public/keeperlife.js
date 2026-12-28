// The keepers on the street (the rules are in keepers.js, what they say in keepertalk.js): what the shop panel of
// nightlife.js shows somebody they know, the place behind the shop, the sauce run with its pot, and their part of the
// Kasi page.
//
//   const folk = h.features.get('keepers')   nightlife.js asks it at the counter:
//     off(id), sub(id), much               the discount, the line of hearts, how much stronger a free sauce is
//     hello(keeper, place)                 the greeting, or null for the counter's own
//     credit(id, rand)                     a wallet that writes in the book when his own is empty, or null
//     bought(keeper, { sauce, tab })       a purchase: what came of it, in words
//     rows(keeper, place, { list, done })  more to choose from: the book, the pot
//     shelf()                              the sauces he has tasted, for the inventory
//     section(redraw)                      the shops on the Kasi page
//     regulars                             the rules (keepers.js)
import * as THREE from './three.module.min.js'
import { KEEPERS, LEVELS, BOOK, RUN, BOSS, keeperAt, keeperOf, momentOf, createKeepers, createPot } from './keepers.js'
import { lead, metres } from './jobkit.js'

const { hypot, sin, cos, min, max, ceil, floor, round, abs } = Math
const JAR = { blessing: '#d6402b', emeka: '#a5571f', marlene: '#7c4a1c', kobus: '#5e2414', craig: '#e2643a', thandi: '#e0a51c', yusuf: '#4d9a3c' }
const KIND = { spaza: 'spaza shop', liquor: 'bottle store', market: 'market table' }
const COVER = 75 // seconds a keeper covers for him
const ARRIVE = 24
const hearts = (n) => '♥'.repeat(n) + '♡'.repeat(3 - n)

export function createKeeperLife(h) {
  if (h.mission) return null
  const { car, el, button, money, prompts, say } = h
  const regulars = createKeepers(h.storage, { played: () => h.played, random: h.random })
  const places = () => h.nightOut?.shops ?? []
  const off = (p) => hypot(p.x - car.x, p.z - car.z)
  const shut = (p) => h.tradingAt(p.kind, p.x, p.z) === 'shut'
  const suburb = (p) => (p.at ??= h.suburbAt(p.x, p.z)?.[0] ?? '')
  // The nearest shop of a keeper, or of any that will do.
  function nearest(ok, n = 1, from = car) {
    const list = []
    for (const p of places()) {
      const d = hypot(p.x - from.x, p.z - from.z)
      if (list.length === n && d >= list[n - 1].d) continue
      const who = keeperAt(p.kind, p.x, p.z)
      if (!who || !ok(who, p, d)) continue
      list.push({ p, who, d })
      list.sort((a, b) => a.d - b.d)
      if (list.length > n) list.pop()
    }
    return list
  }
  const guide = (o) => { h.setGps(o.who.shop, o.p.x, o.p.z); h.closePanel() }

  // ---- at the counter -----------------------------------------------------------------------------------------------
  let hot = -Infinity // when he last had stars
  const moment = (p) => momentOf({ heat: h.chase.heat, fresh: h.now - hot < 150, damage: car.damage, dark: !h.litAt(p.x, p.z), hour: h.hour, wet: h.wet, taxi: h.build.vehicle === 0 })
  function sub(id) {
    const l = regulars.level(id), next = regulars.next(id), owed = regulars.owed(id)
    return [hearts(l) + ' ' + LEVELS[l].name, regulars.off(id) > 0 && round(regulars.off(id) * 100) + '% off', regulars.sulking(id) && 'heard about the stokvel', next && next.need + (next.need === 1 ? ' more visit' : ' more visits') + ' to ' + next.name.toLowerCase(), owed && 'on the book: ' + money(owed)].filter(Boolean).join('  ·  ')
  }
  const tab = (id) => ({ get cash() { return regulars.room(id) }, spend: (rand) => regulars.lend(id, rand) })
  function bought(who, { sauce, tab: credit } = {}) {
    const out = [], r = regulars.bought(who.id)
    if (credit) { out.push(regulars.line(who.id, 'credit')); h.deeds.add('on-the-book') }
    if (r.up) {
      out.push(regulars.line(who.id, ['', 'regular', 'family', 'counter'][r.up]))
      h.cue('rep-up')
      h.deeds.add('keeper-level')
      h.cards.honour(who.name, LEVELS[r.up].name + ': ' + LEVELS[r.up].off * 100 + '% off everything' + (r.up === BOOK.from ? ', a page in the book, and a place behind the shop' : ''))
    }
    if (sauce) {
      const t = regulars.taste(who.id)
      if (t.first) out.push('A new bottle on your shelf: ' + t.count + ' of ' + KEEPERS.length + '.')
      h.hustleOnly('sauce', { n: t.count })
      if (t.boss) out.push('That was the last one. You are the Sauce Boss: every free sauce is half as strong again, and there is a gold bottle on the dash.')
    }
    return out.join(' ')
  }

  // ---- the sauce run ------------------------------------------------------------------------------------------------
  // The pot on the goal card: it tips with the car, so that a player sees what a corner does to it.
  const pot = el('div'), fill = el('i')
  pot.id = 'rw-pot'
  pot.hidden = true
  pot.append(fill)
  h.hud.goal.append(pot)
  // Another keeper's shop, not too near and not too far, preferably one that he will find open.
  function target(from, id) {
    const all = places().map((p) => ({ p, who: keeperAt(p.kind, p.x, p.z), d: hypot(p.x - from.x, p.z - from.z) })).filter((o) => o.who && o.who.id !== id && o.d >= RUN.near && o.d <= RUN.far)
    const lit = all.filter((o) => !shut(o.p)), list = (lit.length ? lit : all).sort((a, b) => a.d - b.d).slice(0, 24)
    return list.length ? list[floor(h.random() * list.length) % list.length] : null
  }
  function carry(who, to) {
    if (h.job || !regulars.canRun(who.id)) return false
    const sauce = createPot(who.id), name = to.who.name + ', ' + suburb(to.p)
    let vx = car.vx, vz = car.vz, lean = 0, spilt = 100, told = 0, slow = 0
    regulars.ran(who.id)
    h.deeds.add('sauce-run')
    const job = { id: 'sauce-run', name: 'Sauce run', title: 'Sauce run  ·  ' + who.sauce.name, kind: 'run', from: 'jobs', stops: [[name, to.p.x, to.p.z]],
      contact: { name: who.name, colour: '#ffb3c4', open: [regulars.line(who.id, 'run').replace('{to}', to.who.name).replace(/[“”]/g, '')], half: ['Half way. Is it still warm? Do not lift the lid, just tell me.'], hurt: ['What was that? That was not a pot noise.', 'I felt that one from here.'], seen: ['Police? Tell them it is lunch.'] } }
    job.run = (dt, now) => {
      const at = lead(h, now, 16)
      if (dt > 0) {
        // The push of the road, from what the car's own speed did since the last frame. More than a tyre can do is a knock.
        const ax = (car.vx - vx) / dt, az = (car.vz - vz) / dt, jump = hypot(car.vx - vx, car.vz - vz)
        vx = car.vx; vz = car.vz
        const side = ax * cos(car.h) + az * sin(car.h)
        if (jump > 1.6 && jump / dt > 28) sauce.knock(jump)
        else { lean += (side - lean) * min(1, dt * 7); sauce.frame(dt, lean) }
      }
      const left = sauce.percent
      if (left < spilt - 4 && h.now - told > 6) { told = h.now; say(left < RUN.refuse ? 'There is almost nothing left in the pot' : ['Something warm runs down the seat', 'The lid lifts and thinks about it', 'That corner cost you a spoon or two'][floor(h.random() * 3)] + '  ·  ' + left + '%', 3, { key: 'pot' }) }
      spilt = min(spilt, left)
      fill.style.transform = 'scaleY(' + sauce.left / 100 + ')'
      pot.style.transform = 'rotate(' + max(-22, min(22, lean * 3)).toFixed(1) + 'deg)'
      h.setCls('potCls', pot, left < RUN.refuse ? 'bad' : left < 60 ? 'mid' : '')
      if (at.d < ARRIVE && car.speed < 1.5) { if ((slow += dt) > 0.4) { arrive(now); return null } } else slow = 0
      return { text: name, meta: 'Pot ' + left + '%  ·  ' + (sauce.refused ? 'nobody will take that' : money(sauce.pay())) + '  ·  ' + (at.d < ARRIVE + 20 ? 'stop at the shop' : at.text), progress: at.done }
    }
    function arrive(now) {
      const left = sauce.percent, line = regulars.line(to.who.id, left < RUN.refuse ? 'none' : left < 80 ? 'half' : 'full')
      now.pay = sauce.pay()
      now.rows = [['Left in the pot', left + '%']]
      if (now.pay) { regulars.delivered(left); h.deeds.add('sauce-run-done') }
      h.end(!sauce.refused, sauce.refused ? 'An empty pot' : undefined)
      say(to.who.name + ': ' + line, 7, { level: 'story' })
    }
    fill.style.background = JAR[who.id]
    pot.hidden = false
    h.begin(job)
    if (!h.deeds.count('pot-told')) { h.deeds.add('pot-told'); h.schedule?.(() => say('The pot on the card tips with the car. Easy round the corners, early on the brakes, and touch nobody', 7), 9000) }
    return true
  }

  // ---- what the counter offers besides the stock ------------------------------------------------------------------------
  function rows(who, p, { list, done }) {
    const out = [], id = who.id, owed = regulars.owed(id)
    if (owed) out.push({ label: 'Pay the book', note: money(owed), about: 'Clean the page: ' + money(owed) + ', due in ' + ceil(max(0, regulars.due(id)) / 60) + ' minutes of play.', disabled: h.wallet.cash < owed, pick() { if (h.charge(owed, who.shop + ', the book', 'food')) { regulars.settle(id); list(regulars.line(id, 'paid')) } } })
    if (regulars.visits(id) && !h.job && !h.stays()) {
      const wait = !regulars.canRun(id), to = wait ? null : (p.run ??= target(p, id))
      if (wait) out.push({ label: 'A pot to carry', note: 'later', about: who.name + ' has nothing on the stove just now.', disabled: true, pick() {} })
      else if (to) out.push({ label: 'Take a pot to ' + to.who.name, note: 'up to ' + money(RUN.base + 100 * RUN.per), about: suburb(to.p) + ', ' + metres(to.d) + ' away. ' + money(RUN.base) + ' and ' + money(RUN.per) + ' for every per cent that is still in it. Under ' + RUN.refuse + '% nobody takes it.', pick() { done(); p.run = null; carry(who, to) } })
    }
    return out
  }

  // ---- behind the shop --------------------------------------------------------------------------------------------------
  let cover = null, look = 0, asked = 0
  function tuck(o) {
    regulars.hid(o.who.id)
    h.deeds.add('behind-the-shop')
    cover = { spot: { id: 'shop:' + o.who.id, place: suburb(o.p) || o.who.shop, kind: 'Yard', name: 'Behind ' + o.who.shop, x: car.x, z: car.z, repair: 0, quiet: true }, until: h.now + COVER, who: o.who }
    h.hide.spots.push(cover.spot)
    return regulars.line(o.who.id, 'behind')
  }
  function uncover() {
    const i = h.hide.spots.indexOf(cover.spot)
    if (i >= 0) h.hide.spots.splice(i, 1)
    cover = null
  }
  function hiding() {
    if (cover) {
      const gone = hypot(cover.spot.x - car.x, cover.spot.z - car.z) > 25
      if (gone || h.now > cover.until || h.chase.heat <= 0) { if (!gone && h.chase.heat > 0) say(cover.who.name + ' knocks on the roof. That is as long as anybody can sell crates', 5, { level: 'story' }); uncover() }
      return
    }
    if (h.chase.heat < 1 || h.chase.seen || h.bust || h.wreck || h.job?.police || car.speed > 5 || h.now < asked) return
    const o = nearest((who, p, d) => d < 32 && regulars.canHide(who.id) && !shut(p))[0]
    if (!o) return
    asked = h.now + 25
    prompts.ask({ id: 'behind', who: o.who.name, urgent: true, colour: '#ffb3c4', text: regulars.line(o.who.id, 'stars').replace(/[“”]/g, ''), seconds: 9, wait: 3, options: [
      { label: 'Hide me', note: COVER + ' s', side: 'heart', can: () => car.speed < 6 && !h.chase.seen, fn: () => tuck(o) },
      { label: 'Not at your shop', side: 'duty', fn: () => {} },
    ] })
  }

  // ---- the gold bottle ----------------------------------------------------------------------------------------------------
  const gold = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.05, 0], [0.055, 0.02], [0.055, 0.1], [0.02, 0.15], [0.02, 0.19], [0.03, 0.2], [0.03, 0.22], [0, 0.22]].map(([x, y]) => new THREE.Vector2(x, y)), 12), new THREE.MeshStandardMaterial({ color: 0xe9b93a, metalness: 0.85, roughness: 0.25, emissive: 0x5a3c05 }))
  gold.visible = regulars.boss
  h.scene.add(gold)
  h.renderer.compile?.(gold, h.camera, h.scene)
  const DASH = { 0: [0.42, -1.62] } // the taxi's dash is further forward than a car's
  function bottle() {
    gold.visible = regulars.boss && !h.borrowed
    if (!gold.visible || gold.parent === h.mesh || !h.mesh) return
    const [x, z] = DASH[h.build.vehicle] ?? [0.38, -0.72]
    gold.position.set(x, (h.body?.height ?? 1.4) * 0.62, z)
    h.mesh.add(gold)
  }

  // ---- the hooks ------------------------------------------------------------------------------------------------------------
  const seek = (q) => KEEPERS.filter((k) => q.length > 2 && (k.name + ' ' + k.shop).toLowerCase().includes(q))
  function frame(dt) {
    if (h.chase.heat > 0) hot = h.now
    if (pot.hidden === (h.job?.id === 'sauce-run')) pot.hidden = !pot.hidden
    if ((look += dt) < 0.5) return
    look = 0
    bottle()
    hiding()
    if (!h.quiet()) return
    for (const n of regulars.frame()) {
      const who = keeperOf(n.id), line = regulars.line(n.id, n.type).replace(/[“”]/g, '')
      h.cases.text(who.name, line + (n.type === 'due' ? ' ' + money(n.rand) + ' in the next ten minutes, any of my shops.' : ' You still owe ' + money(n.rand) + ', and you are one step further from the stove.'))
    }
  }
  function section(redraw) {
    const out = [], tasted = regulars.sauces, status = el('div', 'rw-status')
    status.append(h.chip('Sauces', tasted.length + ' of ' + KEEPERS.length), h.chip('Sauce runs', String(regulars.runs)), h.chip('Best pot', regulars.runs ? regulars.best + '%' : 'none yet'), h.chip('On the books', money(KEEPERS.reduce((n, k) => n + regulars.owed(k.id), 0))))
    out.push(status, el('p', '', 'Seven people run the shops, and they count your visits: one for every stop where you buy something. Something to eat brings their special sauce. Press 4 when you stand outside.'))
    const shelf = el('div', 'kp-shelf')
    for (const k of KEEPERS) { const j = el('div', tasted.includes(k.id) ? 'kp-jar' : 'kp-jar no'); j.append(el('u'), el('span', '', tasted.includes(k.id) ? k.sauce.name.replace(/^.*?’s? /, '') : 'Not yet')); j.firstChild.style.setProperty('--sauce', JAR[k.id]); shelf.append(j) }
    out.push(shelf)
    for (const k of KEEPERS) {
      const l = regulars.level(k.id), next = regulars.next(k.id), o = nearest((who) => who === k)[0], owed = regulars.owed(k.id), b = button('', () => o && guide(o), 'ws-place kp-row')
      b.disabled = !o
      const name = el('strong', '', k.name)
      name.append(el('span', 'kp-hearts', hearts(l)))
      const facts = [k.shop + (o ? ', ' + suburb(o.p) : ''), LEVELS[l].name + (regulars.off(k.id) ? ', ' + round(regulars.off(k.id) * 100) + '% off' : ''), next ? next.need + (next.need === 1 ? ' visit' : ' visits') + ' to ' + next.name.toLowerCase() : regulars.visits(k.id) + ' visits', owed ? 'you owe ' + money(owed) : '', regulars.visits(k.id) && regulars.canRun(k.id) ? 'has a pot to carry' : '', o && shut(o.p) ? 'shut: no power' : '']
      b.append(name, el('small', '', facts.filter(Boolean).join('  ·  ')), el('b', '', o ? metres(o.d) : ''))
      out.push(b)
    }
    out.push(...(h.features.get('sugar')?.rows() ?? []))
    out.push(el('p', 'rw-none', '5 visits: a regular, 10% off. 15: family, 15%, up to ' + money(BOOK.most) + ' on the book for an hour, and they hide you behind the shop. 40: 20%, and you wash up. A choice here sets the sat-nav.'))
    return out
  }
  return {
    regulars, off: regulars.off, sub, bought, rows, section, carry, target, nearest,
    get much() { return regulars.boss ? BOSS : 1 },
    hello: (who, p) => regulars.hello(who, moment(p)),
    credit: (id, rand) => (h.wallet.cash < rand && regulars.room(id) >= rand ? tab(id) : null),
    shelf: () => KEEPERS.map((k) => ({ name: k.sauce.name, colour: JAR[k.id], have: regulars.sauces.includes(k.id) })),
    frame,
    landed() { if (cover) uncover() },
    find(q) {
      const kinds = Object.keys(KIND).filter((k) => q.length > 2 && (k.startsWith(q) || KIND[k].startsWith(q))), who = seek(q), any = q.length > 2 && ['shop', 'sauce', 'keeper', 'food'].some((w) => w.startsWith(q))
      if (!who.length && !kinds.length && !any) return null
      return nearest((k, p) => any || who.includes(k) || kinds.includes(p.kind), 6).map((o) => ({ name: o.who.shop, x: o.p.x, z: o.p.z, note: [KIND[o.p.kind][0].toUpperCase() + KIND[o.p.kind].slice(1), suburb(o.p), regulars.off(o.who.id) ? round(regulars.off(o.who.id) * 100) + '% off' : 'full price', shut(o.p) ? 'dark' : '', metres(o.d)].filter(Boolean).join('  ·  ') }))
    },
    map(g, { X, Y }) {
      for (const p of places()) { if (!keeperAt(p.kind, p.x, p.z)) continue; g.fillStyle = regulars.level(keeperAt(p.kind, p.x, p.z).id) ? '#ff9db3' : '#7ad7ff'; g.fillRect(X(p.x) - 0.8, Y(-p.z) - 0.8, 1.7, 1.7) }
    },
    jobs({ tags }) {
      const o = nearest((who, p) => regulars.visits(who.id) > 0 && regulars.canRun(who.id) && !shut(p))[0] ?? null
      const b = button('', () => { if (o) guide(o) })
      b.disabled = !o
      b.append(el('strong', '', 'Sauce run'), el('small', '', o ? o.who.name + ' has a pot for another keeper. Fetch it at ' + o.who.shop + ', ' + metres(o.d) + ' away: 4 at the counter. What is still in it is what it pays.' : 'Buy something at any shop first. A keeper only gives a pot to somebody she has met.'), tags([['pay', money(RUN.base + RUN.refuse * RUN.per) + '–' + money(RUN.base + 100 * RUN.per)], ['', 'Drive gently']]))
      return [{ tab: 'work', title: 'From the kitchen', rows: [b] }]
    },
    save: () => regulars.save(),
    dispose() {
      if (cover) uncover()
      pot.remove()
      gold.removeFromParent()
      gold.geometry.dispose()
      gold.material.dispose()
    },
  }
}
