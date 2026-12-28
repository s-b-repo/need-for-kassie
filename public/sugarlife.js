// Lekker Lekker Sweets on the road: the shop at the kerb in Orlando West, the boxes in the boot, the constable who
// wants to know what is in them, and the end of it. The rules are in mamasugar.js; what a search finds is inventory.js.
//
//   const sweets = h.features.get('sugar')
//     sweets.sugar               the rules            sweets.shop()   { x, z, h } once its streets have been read
//     sweets.take()              a run, as if he had said yes at the counter
//     sweets.rows()              her part of the shops on the Kasi page
import { createSugar, look, BOX, FREE } from './mamasugar.js'
import { bootOf } from './inventory.js'
import { lead, kerb, metres } from './jobkit.js'
import { shopSign } from './shopsign.js'

const { hypot, sin, cos, atan2, max, ceil, floor, min } = Math
const PLACE = { x: -8522, z: 24438 }, PINK = '#ff8fd0', BLUE = '#7fb2ff'
const NAME = 'Lekker Lekker Sweets', MAMA = 'Mama Sugar'
const DOOR = 26, DROP = 24, CHECK = 0.55 // metres to the counter and to the party, and how many runs meet a constable
const SAYS = {
  ready: ['The boxes are packed. The bow is only for show.', 'You are late. The sweets do not mind, I do.', 'Wipe your hands. These are clean sweets.'],
  wait: ['Nothing is packed. Buy a lollipop or stop looking at my curtain.', 'Lucky is still tying bows. Come back later.'],
  owed: ['You still owe me. Today you drive for the love of sugar.', 'No money today. You know why, and I know why.'],
  small: 'That is a handbag, not a boot. Come back with a real car.',
  full: 'Your boot is full of your own life. Clear it out and come back.',
  stars: 'Not with that behind you! I sell sweets. I have always only sold sweets.',
  lolly: ['A red one. It makes your tongue honest for an hour.', 'Two rand change I do not have. Take another one.'],
  lost: 'Again? Then you drive for nothing again. I am running out of birthdays.',
  sweets: ['Constable takes a lollipop, looks at the ribbon and waves you on.', '“My daughter has a party too on Saturday.” He takes two, and lets you go.', 'He shakes a box. It sounds like sweets. It mostly is.'],
}

export function createSugarLife(h) {
  if (h.mission) return null
  const { car, city, prompts, el, button, money, say } = h
  const sugar = createSugar(h.storage, { played: () => h.played, random: h.random }), side = () => h.features.get('kss')?.side
  // Boot cargo is stripped on reload: clear any stale persisted run so she is never locked out.
  if (sugar.carrying) sugar.back()
  const pick = (list) => list[floor(h.random() * list.length) % list.length], count = () => h.nightOut?.inv?.count(BOX.id) ?? 0
  const bootFree = (vehicle) => {
    const sp = h.nightOut?.inv?.space?.(vehicle)
    if (!sp || !Number.isFinite(sp.boot) || !Number.isFinite(sp.usedBoot)) return 0
    return min(max(0, sp.boot - sp.usedBoot), max(0, BOX.most - count()) * BOX.size)
  }
  const scene = (id, o) => sugar.scene(id) && h.playScene(id, { captain: !!h.features.get('kss')?.sceneOptions?.().captain, ...o })

  // ---- the shop -------------------------------------------------------------------------------------------------------
  let shop = null, sign = null, spots = []
  function build() {
    const at = kerb(h, PLACE.x, PLACE.z, { out: 1.9, reach: 400, kinds: [4, 7] })
    if (!at) return
    shop = at
    const along = (m, out = 0) => ({ x: at.x + sin(at.h) * m - cos(at.h) * out, z: at.z - cos(at.h) * m - sin(at.h) * out }), post = along(3.2, 0.6), y = (p) => city.surface(p.x, p.z, h.ground(p.x, p.z) + 1).y
    sign ??= shopSign(NAME, { line: 'Parties  •  Weddings  •  No questions', foot: 'Sweets on top', board: '#ffe3f2', trim: '#8a2466', ink: '#c2185b' })
    sign.position.set(post.x, y(post), post.z)
    sign.rotation.y = -at.h
    h.scene.add(sign)
    const lucky = along(1.6, 0.4), face = atan2(car.x - at.x, at.z - car.z)
    spots = [{ key: 'sweetshop', kind: 'cast', n: 2, x: at.x, z: at.z, h: face, cast: [
      { role: 'mama', x: at.x, z: at.z, h: at.h + Math.PI / 2, act: 8, figure: 'lady', top: 0xc2387f, legs: 0x5a2350 },
      { role: 'lucky', x: lucky.x, z: lucky.z, h: at.h, act: 8, figure: 'youth', top: 0xf0c437, legs: 0x26303f },
    ] }]
  }
  function clear() { sign?.removeFromParent(); shop = null; spots = [] }

  // ---- how he hears of her ------------------------------------------------------------------------------------------------
  function hear() {
    if (sugar.state !== 'hidden') return
    const boss = h.features.get('keepers')?.regulars.boss
    if (!boss && h.docket.level < 1) return
    if (side()?.rank() >= 2) { sugar.raid(); return }
    sugar.find()
    h.cases.text('Lucky', (boss ? 'They say you ate your way through every counter in town. There is one more. ' : 'They say the KSS knows your name now. Good. We need a driver who does not faint. ') + NAME + ', Orlando West. Ask for Mama. Bring a boot.', [{ id: 'go', text: 'Show me where' }, { id: 'no', text: 'I am off sugar' }], (choice) => { if (choice === 'go') guide() })
  }
  const guide = () => { h.setGps(NAME, shop?.x ?? PLACE.x, shop?.z ?? PLACE.z); h.closePanel() }

  // ---- at the counter ---------------------------------------------------------------------------------------------------------
  let asked = false, still = 0
  function target() { const to = h.place(3000 + h.random() * 3500); return to && { ...to, d: hypot(to.x - car.x, to.z - car.z) } }
  function counter() {
    asked = true
    if (h.chase.heat > 0) return void say(MAMA + ': “' + SAYS.stars + '”', 5, { level: 'story', key: 'sugar' })
    const lolly = { label: 'Only a lollipop', note: money(20), side: 'heart', can: () => h.wallet.cash >= 20, fn: () => { if (h.charge(20, NAME, 'food')) { h.slowmo.gain(0.2); return pick(SAYS.lolly) } } }
    const no = { label: 'Not today', side: 'duty', fn: () => {} }
    const vehicle = h.build.vehicle, big = sugar.boxes(bootOf(vehicle)), n = min(big, sugar.boxes(bootFree(vehicle))), to = sugar.ready && n && !h.borrowed ? target() : null
    const text = !sugar.ready ? pick(SAYS.wait) + ' About ' + ceil(sugar.wait / 60) + ' minutes.' : !big || h.borrowed ? SAYS.small : !n ? SAYS.full : !to ? pick(SAYS.wait) : pick(sugar.owed ? SAYS.owed : SAYS.ready)
    const pay = to && sugar.pay(n, to.d)
    prompts.ask({ id: 'sugar', who: MAMA, colour: PINK, text, seconds: 16, options: [...(to ? [{ label: 'Take ' + n + ' boxes to ' + to.name, note: pay ? money(pay) : 'you owe her', side: 'hustle', can: () => car.speed < 6 && !h.job, fn: () => { first(n, to, pay) } }] : []), lolly, no] })
  }
  const first = (n, to, pay) => { if (!scene('sweets-first', { wait: 0, done: () => load(n, to, pay) })) load(n, to, pay) }

  // ---- the run --------------------------------------------------------------------------------------------------------------------
  let stop = null, since = 0 // the constable at the roadside
  function load(n, to, pay) {
    const inv = h.nightOut?.inv
    if (h.job || !inv) return
    const ownedBefore = count()
    const got = inv.add(BOX.id, n, h.build.vehicle), party = sugar.party(), told = {}
    if (got < n) { if (got) inv.remove(BOX.id, got); return void say(MAMA + ': “' + SAYS.full + '”', 5, { level: 'story' }) }
    sugar.took(n)
    h.deeds.add('sweet-run')
    let at = h.random() < CHECK || sugar.runs === 1 ? 0.3 + 0.3 * h.random() : 2, slow = 0
    h.begin({ id: 'sweet-run', name: 'Sweets for a party', title: 'Sweets for ' + party.what, kind: 'run', from: 'loads', pay, boxes: n, ownedBefore, stops: [[to.name, to.x, to.z]],
      contact: { name: MAMA, colour: PINK, open: [party.says + ' ' + n + ' boxes. If the KSS stops you, you bought sweets.'], half: ['Is the ribbon still on? It must look like a party.'], hurt: ['Those are sweets, not bricks. Drive like it is somebody’s cake.'], seen: ['Smile at them. You are going to a party.'], won: ['Straight back, and do not lick your fingers.'] },
      run(dt, job) {
        const a = lead(h, job, 16), have = count()
        if (have < (job.ownedBefore ?? 0) + job.boxes) { h.end(false, 'The KSS has the boxes'); return null }
        if (at < 1 && a.done >= at && h.chase.heat <= 0 && a.d > 500) { at = 2; stop = roadside(job) }
        if (stop && watch(job) === false) return null
        const hot = h.chase.heat > 0
        if (a.d < DROP && car.speed < 1.5 && !hot) { if ((slow += dt) > 0.5) { h.end(true); return null } } else slow = 0
        if (hot && a.d < 120 && !told.hot) { told.hot = 1; say('Nobody opens a party with blue lights outside. Lose them first', 4) }
        return { text: to.name, meta: job.boxes + ' boxes  ·  ' + (job.pay ? '' : 'for nothing  ·  ') + (hot && a.d < 120 ? 'lose ' + h.KSS + ' first' : a.d < DROP + 20 ? 'stop at the gate' : a.text), progress: a.done }
      } })
  }
  // A patrol car on the shoulder some way down his own route, and somebody next to it with a hand up.
  function roadside(job) {
    const p = job.route?.points
    if (!p) return null
    let from = Infinity, k = 0
    for (let i = 0; i < p.length; i += 2) { const d = hypot(p[i] - car.x, p[i + 1] - car.z); if (d < from) { from = d; k = i } }
    let left = 170
    while (k + 3 < p.length && left > 0) { left -= hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]); k += 2 }
    const way = atan2(p[k] - (p[k - 2] ?? car.x), (p[k - 1] ?? car.z) - p[k + 1]), r = city.nearestRoad(p[k], p[k + 1], 40), side = r && cos(r.h - way) >= 0 ? 1 : -1
    const at = kerb(h, p[k], p[k + 1], { out: 0.4, side, reach: 50, kinds: [1, 7], length: 12 })
    if (!at || hypot(at.x - car.x, at.z - car.z) < 70) return null
    const actor = h.actors.add({ id: 'sweets-kss', name: h.KSS, vehicle: 5, build: { ...h.stock, vehicle: 5, paint: 7, glow: 0 }, colour: BLUE, x: at.x, z: at.z, h: at.h, siren: true })
    const x = at.x - sin(at.h) * 4.2 + cos(at.h) * 0.6, z = at.z + cos(at.h) * 4.2 + sin(at.h) * 0.6
    say('A constable has a hand up further on. Pull over next to the blue lights, or drive past and make him curious', 6, { level: 'story', key: 'sugar' })
    return { actor, x, z, near: Infinity, asked: false, spot: { key: 'sweets-kss' + floor(h.now), kind: 'cast', n: 1, x, z, h: at.h + Math.PI, cast: [{ role: 'constable', x, z, h: at.h + Math.PI, act: 6, figure: 'guard', top: 0x1f3557, legs: 0x1a2233 }] } }
  }
  // Past him without stopping is one thing, a word with him another.
  function watch(job) {
    const d = hypot(stop.x - car.x, stop.z - car.z)
    if (!stop.asked && h.chase.heat <= 0) {
      if (d < 30 && car.speed < 2) {
        stop.asked = true
        const inspect = () => {
          if (look(h.random) === 'sweets') { leave(20); return pick(SAYS.sweets) }
          leave(4); h.raiseChase(3, 3); h.filed('hot-job', { heat: 2 }); return 'He lifts the lollipops. He stops smiling. Drive!'
        }
        const bolt = () => { leave(4); h.raiseChase(2, 2); return 'He is already talking to his shoulder.' }
        prompts.ask({ id: 'boxes', who: h.KSS + ' constable', colour: BLUE, urgent: true, text: 'Papers are fine. What is in the boxes?', seconds: 14,
          pass: () => (!stop || stop.done ? undefined : car.speed > 4 || hypot(stop.x - car.x, stop.z - car.z) > 45 ? bolt() : inspect()),
          options: [
            { label: 'Sweets. For ' + job.title.replace('Sweets for ', ''), side: 'heart', fn: inspect },
            { label: 'Leave him one box', note: 'one less', side: 'hustle', fn: () => { h.nightOut.inv.remove(BOX.id, 1); job.pay = Math.round((job.pay * (job.boxes - 1)) / job.boxes / 10) * 10; job.boxes--; h.goalCard({ pay: money(job.pay) }); leave(20); return 'He did not see you, and you did not see him with it.' } },
            { label: 'Put your foot down', note: '★★', side: 'duty', fn: bolt },
          ] })
      } else if (d > stop.near + 45 && stop.near < 60) { stop.asked = true; leave(6); h.raiseChase(2, 2); say('You drove past him. He takes that personally', 4, { level: 'alarm' }) }
    }
    if (stop.asked && !stop.done && d > 45) { prompts.close('boxes'); leave(6); h.raiseChase(2, 2); say('You drove off while he was talking to you', 4, { level: 'alarm' }) }
    stop.near = min(stop.near, d)
    if (d > 700 || (stop.until && h.now > stop.until && d > 90)) gone()
  }
  const leave = (s) => { if (stop) { stop.done = true; stop.until = h.now + s } }
  function gone() { stop?.actor.remove(); stop = null; prompts.close('boxes') }

  // ---- how it ends -----------------------------------------------------------------------------------------------------------------
    function over({ job, won, paid }) {
    if (job.id !== 'sweet-run') return
    gone()
    const inv = h.nightOut?.inv, left = count(), ownedBefore = job.ownedBefore ?? 0
    const take = min(max(0, left - ownedBefore), job.boxes)
    if (take) inv.remove(BOX.id, take)
    if (won) {
      const r = sugar.delivered(job.boxes, paid ?? job.pay ?? 0)
      h.deeds.add('sweet-run-done')
      if (r.bonus) { h.pay(r.bonus, 'Mama Sugar’s envelope', 'loads'); if (!scene('sweets-paid')) say(MAMA + ': “Three parties. The envelope is on the counter, count it outside.” ' + money(r.bonus), 7, { level: 'story' }) }
      else if (r.free) say(sugar.owed ? MAMA + ': “That is one. ' + sugar.owed + ' to go.”' : MAMA + ': “Now we are square. Do not make it a habit.”', 5, { level: 'story' })
      return
    }
    if (left < ownedBefore + job.boxes) { sugar.lost(); if (!scene('sweets-lost')) say(MAMA + ': “' + SAYS.lost + '” You owe her ' + sugar.owed + ' runs', 7, { level: 'story' }) }
    else { sugar.back(); say('Lucky came to fetch the boxes. No money, but no debt either', 5, { level: 'story' }) }
  }
  function raided() {
    if (!sugar.raid()) return
    if (!scene('sweets-raid', { wait: 9000 })) say(NAME + ' has a KSS seal on the door', 5, { level: 'story' })
  }

  // ---- the hooks --------------------------------------------------------------------------------------------------------------------
  const facts = () => (sugar.owed ? 'you owe her ' + sugar.owed + (sugar.owed === 1 ? ' run' : ' runs') : sugar.ready ? 'the boxes are packed' : 'packing, ' + ceil(sugar.wait / 60) + ' min')
  function rows() {
    if (sugar.state === 'hidden') return []
    const b = button('', guide, 'ws-place kp-row'), closed = sugar.state === 'closed'
    b.disabled = closed
    b.append(el('strong', '', MAMA), el('small', '', closed ? NAME + ', Orlando West  ·  a KSS seal on the door. She will never give you a sweet again' : [NAME + ', Orlando West', sugar.runs + (sugar.runs === 1 ? ' party' : ' parties'), facts(), !sugar.owed && sugar.toEnvelope + ' more to an envelope'].filter(Boolean).join('  ·  ')), el('b', '', closed ? '' : metres(hypot(PLACE.x - car.x, PLACE.z - car.z))))
    return [b]
  }
  return {
    sugar, rows, take: () => { const n = sugar.boxes(bootFree(h.build.vehicle)), to = target(); if (n && to && sugar.ready) first(n, to, sugar.pay(n, to.d)) },
    shop: () => shop, get stop() { return stop },
    frame(dt) {
      if ((since += dt) < 0.4) return
      since = 0
      if (stop && !h.job) gone()
      const d = hypot(PLACE.x - car.x, PLACE.z - car.z)
      if (sugar.state === 'open' && d < 700 && !shop) build()
      else if (shop && (d > 1100 || sugar.state !== 'open')) clear()
      if (h.quiet()) { hear(); if (sugar.state === 'open' && side()?.rank() >= 2) raided() }
      if (!shop) return
      const near = hypot(shop.x - car.x, shop.z - car.z)
      if (near > 60) asked = false
      still = near < DOOR && car.speed < 1 && !h.job && !h.bust && !h.stays() ? still + 0.4 : near < DOOR && car.speed < 1 && !h.job && h.chase.heat > 0 ? still + 0.4 : 0
      if (still > 0.7 && !asked && h.$('panel').hidden) counter()
    },
    ended(o) { over(o); if (o.job.id === 'kss-ride' && o.won) raided() },
    people: () => (stop ? [...spots, stop.spot] : spots),
    marks: () => (sugar.state === 'open' ? [{ x: shop?.x ?? PLACE.x, z: shop?.z ?? PLACE.z, colour: PINK, r: 3.4 }] : []),
    find(q) { return sugar.state === 'open' && q.length > 2 && ['sweets', 'mama sugar', 'lekker lekker sweets', 'sugar', 'shop'].some((w) => w.startsWith(q)) ? [{ name: NAME, x: PLACE.x, z: PLACE.z, note: 'Sweet shop  ·  Orlando West  ·  ' + facts() }] : null },
    jobs({ tags }) {
      if (sugar.state !== 'open') return null
      const b = button('', guide)
      b.append(el('strong', '', 'Sweets for a party'), el('small', '', 'Boxes from ' + NAME + ' in Orlando West, with something under the sweets. ' + (sugar.owed ? 'You owe her ' + sugar.owed + '.' : sugar.ready ? 'They are packed.' : 'Ready in ' + ceil(sugar.wait / 60) + ' minutes of play.')), tags([['pay', sugar.owed ? 'For nothing' : money(1500) + '–' + money(7000)], ['risk', 'A search may find it'], ['', 'Lost: ' + FREE + ' runs for free']]))
      return [{ tab: 'crime', title: 'Mama Sugar', rows: [b] }]
    },
    save: () => sugar.save(),
    dispose() { if (sugar.carrying) sugar.back(); gone(); clear(); if (sign) { sign.geometry.dispose(); sign.material.map?.dispose(); sign.material.dispose() } },
  }
}
