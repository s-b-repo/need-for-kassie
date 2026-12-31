// What the five networks (networks.js) are good for, on the road: the two kinds of work besides driving a load (a tail
// nobody notices, a front watched from across the street), Silk Purse's debtors, what they do for somebody they trust, the
// favours they ask for it, and the war of the week. The board (U) draws its rows with row() and lists offers().
import { NETWORKS, PERKS, USEFUL, TRUSTED, HOSTILE, WAR_TARGET, rivalsOf, weekOf, levelOf } from './networks.js'
import { lead, metres, kerb, beyond, createRunaway, createUnstick, point } from './jobkit.js'

const { hypot, max, min, sin, cos, atan2, floor, ceil, round, PI } = Math
export const TAIL = { near: 20, far: 60, lost: 260, meet: 130, patience: 40, hold: 90, nerve: 4, pay: 2500, limit: 420 }
export const WATCH = { near: 14, far: 40, hold: 60, nerve: 3, pay: 1800, look: [9, 16], stare: 3 }
export const DEBT = { pay: 4200, per: 30, hold: 3, reach: 9, health: 5 }
export const FAVOUR = { every: 900, near: 1300, limit: 260 }
export const BOSS_FAVOURS = Object.freeze({
  ghost: Object.freeze({
    id: 'ghost-hotswap', network: 'ghost', title: 'Hot-Swap to the Chop Shop', limit: 240, heat: 1, bonusCash: 3500,
    intro: 'A hot coupe with a live tracker needs to disappear inside our chop shop before the Kestrel locks it. Lose the tail and park it cleanly.',
    task: 'Hot-swap to the chop shop', done: 'Tracker dead, VIN cold. The Foreman keeps a spare plate set for you.',
  }),
  ledger: Object.freeze({
    id: 'ledger-pickup', network: 'ledger', title: 'Silent Getaway Pickup', limit: 240, stealth: true, bonusCash: 4000,
    intro: 'One of our people just finished a quiet booking. Pull up with no hooter, kill the lights at night, pick them up, and drop them two suburbs away.',
    task: 'Silent extraction drop', done: 'Clean extraction. Nobody saw the plate. The Accountant marks your ledger.',
  }),
  copper: Object.freeze({
    id: 'copper-blackout', network: 'copper', title: 'Substation Distraction', limit: 240, hold: 30, bonusCash: 4500,
    intro: 'Chrome’s boys are cutting copper off the substation line. Drop power on that block and hold the street for thirty seconds while the van clears.',
    task: 'Substation blackout distraction', done: 'Three reels of clean copper loaded in the dark. Chrome sends your cut.',
  }),
  line: Object.freeze({
    id: 'line-bypass', network: 'line', title: 'N1 Toll-Dodge Convoy Escort', limit: 260, avoidTolls: true, bonusCash: 4000,
    intro: 'A two-truck load is coming south off the N1. Scout the back-road bypass to our depot ahead of the convoy and stay clear of every gantry.',
    task: 'Toll-dodge bypass scout', done: 'Convoy rolled through untouched. The Dispatcher remembers a clean scout.',
  }),
  silk: Object.freeze({
    id: 'silk-invoice', network: 'silk', title: 'VIP Invoice Swap at Sandton', limit: 250, fragile: true, bonusCash: 5000,
    intro: 'Two shell-company binders have to swap desks in Sandton before close of business. Not a dent on the car and not a crease on the folder.',
    task: 'Sandton VIP invoice swap', done: 'Signed, stamped, and laundered before tea. The Notary owes you one.',
  }),
})
export const debtPay = (standing) => DEBT.pay + DEBT.per * max(0, round(standing))
const ICON = { run: '↗', hit: '✕', tail: '◎', watch: '◉', debt: 'R', sitdown: '⚑' }
const KIND = { run: 'Drive', hit: 'Stop a runner', tail: 'Follow', watch: 'Watch', debt: 'Bring in a debt', sitdown: 'Sit-Down Tribute' }
const wrap = (a) => atan2(sin(a), cos(a))

// How near a tail is: 'close' he sees you, 'good', 'far' it does not count.
export const tailZone = (d) => (d < TAIL.near ? 'close' : d <= TAIL.far ? 'good' : 'far')

export function createNetworkLife(h) {
  const { nets, NET, car, say, money, el, button } = h
  let work = null, serial = 0, slow = 0, favourAt = 500, warTold = false, escort = null
  const left = []
  const inbox = () => h.features.get('empire')?.inbox
  const busy = () => !!(h.job || h.bust || h.wreck > 0 || h.travelling || h.netSquad || h.mission || h.racing())

  // ---- what they have for him ----------------------------------------------------------------------------------------------
  function offers() {
    const out = []
    for (const n of NETWORKS) {
      const s = nets.standing(n.id)
      if (s <= HOSTILE) {
        const cost = nets.sitDownCost?.(n.id)
        out.push({
          id: 'sitdown:' + n.id, kind: 'sitdown', network: n.id, name: 'Sit-Down Tribute: ' + n.name, pay: 0, cost,
          text: 'Marked by ' + n.name + '. Deliver seized rival cargo to a neutral drop so ' + n.boss + ' lifts the mark, or pay ' + (cost ? money(cost) : 'tribute') + ' at the board.',
        })
        continue
      }
      const own = nets.fronts.filter((f) => f.network === n.id).sort((a, b) => hypot(a.x - car.x, a.z - car.z) - hypot(b.x - car.x, b.z - car.z))[0]
      if (!own || hypot(own.x - car.x, own.z - car.z) > 15000) continue
      const r = rivalsOf(n.id)[0]
      if (!r) continue // Silk Purse has no rivals: it has debtors
      const f = nets.fronts.filter((x) => x.network === r && h.routable(car, x)).sort((a, b) => hypot(a.x - car.x, a.z - car.z) - hypot(b.x - car.x, b.z - car.z))[0]
      out.push({ id: 'tail:' + n.id, kind: 'tail', network: n.id, against: r, name: 'Follow a car of ' + NET[r].name, pay: TAIL.pay, text: n.name + ' want to know where he goes. Stay between ' + TAIL.near + ' and ' + TAIL.far + ' metres behind him for ' + TAIL.hold + ' seconds. Nearer, and he knows.' })
      if (f) out.push({ id: 'watch:' + n.id, kind: 'watch', network: n.id, against: r, front: f, name: 'Watch the ' + f.kind + ' in ' + f.suburb, pay: WATCH.pay, text: n.name + ' want to know who goes in. Stand still within ' + WATCH.far + ' metres for ' + WATCH.hold + ' seconds, not at the door, and touch nothing while the man looks your way.' })
    }
    const s = nets.standing('silk')
    if (s > -20) out.push({ id: 'debt:silk', kind: 'debt', network: 'silk', name: 'Somebody owes Silk Purse', pay: debtPay(s), text: 'He bought a phone shop with their money and drives a car with their money. Stop the car, stand beside it, and he remembers.' })
    return out
  }
  const row = (o, i, fn) => {
    const b = button('', fn, o.kind === 'hit' ? '' : 'rw-strip')
    if (i < 9) b.dataset.key = String(i + 1)
    b.append(el('strong', '', (i < 9 ? i + 1 + '  ' : '') + ICON[o.kind] + '  ' + o.name + '   ·   ' + money(o.pay)), el('small', '', KIND[o.kind] + ' for ' + NET[o.network].name + '. ' + o.text))
    return b
  }

  // ---- the road ---------------------------------------------------------------------------------------------------------------------
  const begin = (w, def) => { work = w; h.closePanel(); h.begin({ kind: 'net', from: 'crews', limit: 1e6, network: null, run: (dt, job) => (work === w ? w.run(dt, job) : null), ...def }) }
  async function start(o) {
    if (busy()) return say('Finish this first', 3)
    if (h.chase.heat > 0) return say('Lose KSS first', 3)
    if (o.kind === 'watch') return watch(o)
    if (o.kind === 'sitdown') return sitDownRun(o)
    const at = beyond(h, 140, 260, { out: -1.6, kinds: [3, 7], length: 40, blocked: true })
    if (!at) return say('Nobody drives here. Try from a street with houses', 4)
    if (o.kind === 'debt') return debt(o, at)
    let line = null
    for (const d of [4200, 3200, 5200, 2600]) {
      const to = h.place(d)
      line = to && h.routable(at, to) ? await h.actors.line({ x: at.x, z: at.z }, { x: to.x, z: to.z, name: to.name }).catch(() => null) : null
      if (line) break
    }
    if (!line || busy()) return say(line ? 'Too late: you are busy' : 'He took a road nobody knows. Try again', 4)
    tail(o, at, line)
  }
  function tail(o, at, line) {
    const them = NET[o.against], build = { ...h.stock, vehicle: them.vehicle, paint: floor(h.random() * 12), glow: 0 }
    const his = h.actors.add({ id: 'net-tail-' + ++serial, name: 'Him', vehicle: them.vehicle, build, x: at.x, z: at.z, h: at.h, colour: them.colour, edge: true, mode: 'drive', onHit: () => { w.hit = true } })
    const w = { kind: o.kind, o, actor: his, held: 0, nerve: 0, met: false, wait: TAIL.patience, clock: TAIL.limit }
    w.run = (dt) => {
      const d = hypot(his.car.x - car.x, his.car.z - car.z), zone = tailZone(d)
      h.beacon.visible = false
      point(h, his.car.x, his.car.z)
      // He starts his car when you have found him, or when he has waited long enough: before that nobody can lose him.
      if (!w.met && ((w.wait -= dt) <= 0 || d < TAIL.meet)) { w.met = true; his.follow(line, { off: -1.7, pace: 0.55, corner: 0.6, passes: true }); say('He pulls away. Stay behind him', 4) }
      w.clock -= dt
      if (w.hit) return void h.end(false, 'He knows your bumper now')
      if (w.hoot) w.nerve += 1.5
      w.hoot = false
      w.nerve = max(0, w.nerve + (zone === 'close' ? dt * (d < 10 ? 1.8 : 1) : -dt * 0.25))
      if (zone === 'good') w.held += dt
      if (w.nerve >= TAIL.nerve) return void h.end(false, 'He has seen you')
      if (!w.met) return d > TAIL.lost * 3 ? void h.end(false, 'You lost him') : { text: 'He is still parked. Get behind him', meta: metres(d), left: w.wait }
      if (d > TAIL.lost || w.clock <= 0) return void h.end(false, 'You lost him')
      if (w.held >= TAIL.hold || (his.arrived && w.held >= TAIL.hold * 0.6)) return void won(w)
      if (his.arrived) return void h.end(false, 'He is home, and you saw half of it')
      return { text: zone === 'close' ? 'Too close: drop back' : zone === 'good' ? 'Just like that' : 'Closer', meta: metres(d) + ' behind him  ·  ' + ceil(TAIL.hold - w.held) + ' s to go' + (w.nerve > 0.5 ? '  ·  he looks in the mirror' : ''), left: null, progress: w.held / TAIL.hold }
    }
    begin(w, { id: 'net-tail', name: o.name, pay: o.pay, text: o.text })
    say('That one, in front of you. ' + TAIL.near + ' to ' + TAIL.far + ' metres, and no hooter', 6)
  }
  function watch(o) {
    const f = o.front, r = h.city.nearestRoad(f.x, f.z, 40), way = r ? atan2(r.x - f.x, -(r.z - f.z)) : 0
    const w = { kind: 'watch', o, held: 0, nerve: 0, look: 6, stare: 0, clock: 60 + hypot(f.x - car.x, f.z - car.z) / 8, way }
    w.run = (dt, job) => {
      const go = lead(h, job, 60, f), d = go.d
      if (d > WATCH.far + 20) {
        if ((w.clock -= dt) <= 0) return void h.end(false, 'They have gone home')
        return { text: o.front.label, meta: go.text, left: w.clock, progress: go.done }
      }
      h.beacon.visible = false
      if (w.stare > 0) w.stare -= dt
      else if ((w.look -= dt) <= 0) { w.stare = WATCH.stare; w.look = WATCH.look[0] + (WATCH.look[1] - WATCH.look[0]) * h.random(); say('He looks this way. Hands off everything', 2.4, { key: 'net' }) }
      const still = car.speed < 0.6, seen = d < WATCH.near ? 1 : w.stare > 0 && (!still || (h.night > 0.4 && !car.dark)) ? 2 : 0
      w.nerve = max(0, w.nerve + (seen ? dt * seen : -dt * 0.2) + (w.hoot ? 2 : 0))
      w.hoot = false
      if (w.nerve >= WATCH.nerve) return void h.end(false, 'They know the car now')
      if (still && d <= WATCH.far && d >= WATCH.near) w.held += dt
      if (w.held >= WATCH.hold) return void won(w)
      return { text: d < WATCH.near ? 'Not at the door' : d > WATCH.far ? 'A little closer' : !still ? 'Stand still' : w.stare > 0 ? 'He is looking' : 'Watching', meta: metres(d) + ' away  ·  ' + ceil(WATCH.hold - w.held) + ' s' + (w.nerve > 0.4 ? '  ·  they are talking about you' : ''), left: null, progress: w.held / WATCH.hold }
    }
    begin(w, { id: 'net-watch', name: o.name, pay: o.pay, stops: [[f.label, f.x, f.z]], text: o.text })
    say(o.text, 7)
  }
  function debt(o, at) {
    const run = createRunaway(h, { id: 'net-debt-' + ++serial, name: 'The debtor', vehicle: 12, build: { ...h.stock, vehicle: 12, paint: floor(h.random() * 12), glow: 0 }, x: at.x, z: at.z, h: at.h, colour: NET.silk.colour, health: DEBT.health, quick: 0.72, onRam: (n) => say(run.down ? 'He is done running. Pull up beside him' : 'He felt that. ' + n + ' more', 2, { key: 'net' }) })
    const w = { kind: 'debt', o, actor: run.actor, t: 0, clock: 200 }
    w.run = (dt) => {
      const d = run.dist
      h.beacon.visible = false
      point(h, run.car.x, run.car.z)
      if ((w.clock -= dt) <= 0 || d > 600) return void h.end(false, 'He is over the border by now')
      if (!run.down) return { text: 'Stop his car', meta: metres(d) + '  ·  ' + run.hits + ' good hits', left: w.clock, progress: 1 - run.health / run.of }
      const beside = d < DEBT.reach && car.speed < 1
      w.t = beside ? w.t + dt : 0
      if (w.t >= DEBT.hold) { say('“I was on my way to you!” He pays, in notes, with interest', 5); return void won(w) }
      return { text: beside ? 'He looks for his wallet' : 'Pull up beside him', meta: beside ? 'Stand still' : metres(d), left: w.clock, progress: w.t / DEBT.hold }
    }
    begin(w, { id: 'net-debt', name: o.name, pay: o.pay, text: o.text })
    say('He is in the car in front of you, and he has seen you too', 5)
  }
  function sitDownRun(o) {
    const a = beyond(h, 1100, 2200, { out: -1.3, kinds: [3, 7], blocked: true })
    if (!a) return say('No neutral street in range for a sit-down. Drive towards town and try again', 4)
    const n = NET[o.network]
    const w = { kind: 'sitdown', o, t: 0, clock: 260 }
    w.run = (dt, job) => {
      const go = lead(h, job, 14, a), there = go.d < 15 && car.speed < 1.2
      if ((w.clock -= dt) <= 0) return void h.end(false, 'You missed the sit-down')
      if (h.chase.heat > 0 && there) return { text: 'Lose KSS first', meta: 'They will not sit with sirens outside', left: w.clock, progress: go.done }
      w.t = there ? w.t + dt : 0
      if (w.t >= 2.5) return void won(w)
      return { text: there ? 'Handing over the rival cargo' : 'Neutral sit-down at ' + a.road, meta: there ? 'Stand still' : go.text, left: w.clock, progress: there ? w.t / 2.5 : go.done }
    }
    begin(w, { id: 'net-sitdown', name: 'Sit-Down Tribute: ' + n.name, pay: 0, stops: [[a.road, a.x, a.z]], text: 'Bring seized rival cargo to ' + a.road + ' so ' + n.boss + ' calls off the lookouts.' })
    say('Neutral drop at ' + a.road + '. Clean arrival lifts the mark from ' + n.name, 6)
  }
  function paySitDown(id) {
    const r = nets.sitDown?.(id, { mode: 'cash', spend: (amt, label) => h.charge?.(amt, label, 'bribes') === true })
    if (!r?.ok) { say(r?.reason === 'insufficient-funds' ? 'Need ' + money(r.cost) + ' for the sit-down' : 'No sit-down needed', 4); return false }
    h.netNews?.(r.news)
    say(NET[id].name + ' took the tribute  ·  standing ' + round(r.standing) + '. The mark is lifted', 6)
    h.closePanel?.()
    return true
  }
  function won(w) {
    w.won = true
    h.end(true)
  }

  // ---- 5 signature boss favours ---------------------------------------------------------------------------------------------------------
  function favour(n) {
    const spec = BOSS_FAVOURS[n.id] ?? BOSS_FAVOURS.ghost
    const boss = n.boss.replace(/^the /, 'The ')
    return inbox()?.put({ key: 'favour', from: boss, wait: 60, ok: () => !busy(), pass: () => refuse(n),
      text: spec.title + ': ' + spec.intro,
      replies: [{ label: 'On it.', fn: () => startBossFavour(n, spec, boss) }, { label: 'Not today.', fn: () => refuse(n) }] })
  }
  function startBossFavour(n, spec, boss) {
    if (busy()) return say(boss + ': “Another time then.”', 3)
    const ownFront = nets.fronts.filter((f) => f.network === n.id && h.routable?.(car, f)).sort((a, b) => hypot(a.x - car.x, a.z - car.z) - hypot(b.x - car.x, b.z - car.z))[0]
    const a = spec.network === 'ghost' && ownFront ? { x: ownFront.x, z: ownFront.z, road: ownFront.label }
      : beyond(h, 950, FAVOUR.near + 500, { out: -1.3, kinds: [3, 7], blocked: true })
    if (!a) return say(boss + ': “Another time then.”', 3)
    const w = { kind: 'favour', spec, o: { network: n.id }, t: 0, clock: spec.limit, hurt: car.damage ?? 0, struck: false, blacked: false }
    if (spec.heat) h.chase?.raise?.(spec.heat, spec.heat)
    w.run = (dt, job) => {
      const go = lead(h, job, 14, a), there = go.d < 16 && car.speed < 1.2
      if ((w.clock -= dt) <= 0) return void h.end(false, 'Too late')
      if (spec.fragile && (car.damage ?? 0) - w.hurt > 0.08) return void h.end(false, 'You creased the Silk Purse binders')
      if (spec.stealth && w.hoot) { w.hoot = false; return void h.end(false, 'You hooted at a silent pickup') }
      if (spec.network === 'copper') {
        if (go.d < 45 && !w.blacked) {
          w.blacked = true
          const b = h.blockAt?.(a.x, a.z)
          if (b !== null && b !== undefined && b >= 0) { h.mains?.cut?.(b, 0.8); h.syncGrid?.() }
          say('Block lights dropped. Hold the street for ' + spec.hold + ' seconds while Chrome’s crew clears', 5)
        }
        if (w.blacked && go.d < 55) {
          w.t += dt
          if (w.t >= spec.hold) return void won(w)
          return { text: 'Holding substation street', meta: ceil(spec.hold - w.t) + ' s left', left: w.clock, progress: w.t / spec.hold }
        }
        return { text: spec.task + ' · ' + a.road, meta: go.text, left: w.clock, progress: go.done }
      }
      if (spec.heat && there && (h.chase?.heat ?? 0) > 0) return { text: 'Lose KSS before pulling in', meta: 'Tracker hot', left: w.clock, progress: go.done }
      if (spec.stealth && there && h.night > 0.4 && !car.dark) return { text: 'Kill headlights (L)', meta: 'Silent pickup', left: w.clock, progress: go.done }
      w.t = there ? w.t + dt : 0
      if (w.t >= 2) return void won(w)
      return { text: there ? spec.title : spec.task + ' · ' + a.road, meta: there ? 'Stand still' : go.text, left: w.clock, progress: there ? w.t / 2 : go.done }
    }
    begin(w, { id: 'net-favour', name: spec.title + ' (' + n.name + ')', pay: spec.bonusCash ?? 0, stops: [[a.road, a.x, a.z]], text: spec.intro })
    say(boss + ': ' + spec.title + ' · ' + a.road, 6)
  }
  const refuse = (n) => { h.netNews(nets.note('refused', { network: n.id })); say(n.name + ' will remember that you were busy', 4) }

  // ---- what they do for him ------------------------------------------------------------------------------------------------------------
  function use(id) {
    if (nets.perkLeft(id, h.played) !== 0) return
    if (h.job && id !== 'ledger') return say('Not during a job', 3)
    if (id === 'ghost') {
      const inv = h.nightOut?.inv
      if (!inv?.add('plates', 1, h.build.vehicle)) return say('You have two sets already. Use one first: press I', 4)
      say('A set of plates on the back seat. Press I out of sight, and KSS looks for another car', 6)
    } else if (id === 'copper') {
      const b = h.blockAt(car.x, car.z)
      if (b === null || b === undefined || b < 0 || h.mains.off(b)) return say('It is dark here already', 3)
      h.mains.cut(b, PERKS.copper.seconds / 150)
      h.syncGrid()
      say('Somebody pulled the big switch. Two minutes of dark', 5)
    } else if (id === 'ledger') {
      const at = kerb(h, car.x - sin(car.h) * 45, car.z + cos(car.h) * 45, { out: -1.6, kinds: [1, 8], reach: 60, length: 12, blocked: true })
      if (!at) return say('He cannot get to you here. Try from a street', 3)
      callEscort(at)
    }
    nets.usePerk(id, h.played)
    h.closePanel()
  }
  // A car that stays behind him and is in the way of whoever follows.
  function callEscort(at) {
    const stuck = createUnstick(h.random), s = h.spec_
    const actor = h.actors.add({ id: 'net-escort-' + ++serial, name: 'Your escort', vehicle: 9, build: { ...h.stock, vehicle: 9, paint: 1, glow: 0 }, x: at.x, z: at.z, h: car.h, colour: NET.ledger.colour, mode: 'drive', soft: 1, tune: { ...s, top: s.top * 1.05, acc: s.acc * 1.15 },
      think(dt, a) {
        const c = a.car, i = a.input, tx = car.x - sin(car.h) * 13, tz = car.z + cos(car.h) * 13, d = hypot(tx - c.x, tz - c.z), err = wrap(atan2(tx - c.x, -(tz - c.z)) - c.h)
        const want = d < 5 ? car.speed : min(s.top, car.speed + d * 0.6)
        i.dir = d < 4 ? 0 : max(-1, min(1, err * 2.4))
        i.gas = c.speed < want ? 1 : 0
        i.brake = c.speed > want + 2 ? 0.7 : 0
        i.hand = false
        if (i.gas && d > 6) stuck(dt, c, i)
      } })
    escort = { actor, until: h.now + PERKS.ledger.seconds }
    say('A grey saloon pulls out behind you and stays there. Ninety seconds', 6)
  }
  function escortFrame(dt) {
    const e = escort, c = e.actor.car
    if (h.now > e.until || e.actor.gone || e.actor.dist > 400) {
      if (!e.actor.gone) { Object.assign(e.actor, { mode: 'stand', think: null, colour: null }); left.push(e.actor) }
      escort = null
      return say('The grey saloon turns off. You are on your own', 4)
    }
    // Whoever is close behind it has nowhere to go.
    for (const u of [...h.chase.units, ...h.hunters.units ?? []]) {
      const o = u.car
      if (o && !u.role && hypot(o.x - c.x, o.z - c.z) < 11) { const k = max(0, 1 - 1.6 * dt); o.vx *= k; o.vz *= k }
    }
  }

  // ---- the board ----------------------------------------------------------------------------------------------------------------------------
  function standing(n) {
    const box = el('div', 'net-bar'), i = el('i'), s = n.standing, lvl = levelOf(s), perk = PERKS[n.id]
    i.style.width = (s + 100) / 2 + '%'
    i.style.background = s <= -20 ? '#ff6464' : n.colour
    box.append(i)
    for (const at of [USEFUL, TRUSTED]) { const m = el('b', s >= at ? 'on' : ''); m.style.left = (at + 100) / 2 + '%'; box.append(m) }
    box.setAttribute('role', 'img')
    box.setAttribute('aria-label', 'Standing ' + round(s) + ' of 100')
    const out = [box, el('small', 'net-perk', [1, 2].map((k) => (k === 1 ? 'At ' + USEFUL : 'At ' + TRUSTED) + (lvl >= k ? ' ✓ ' : ': ') + perk.text[k - 1]).join('. ') + '. Now ' + round(s) + '.')]
    const wait = nets.perkLeft(n.id, h.played)
    if (wait !== null) { const b = button(wait > 0 ? perk.use + '  ·  in ' + ceil(wait / 60) + ' min' : perk.use, () => use(n.id), 'net-use'); b.disabled = wait > 0; out.push(b) }
    const tributeCost = nets.sitDownCost?.(n.id)
    if (tributeCost) {
      const sb = button('Sit-Down Tribute  ·  ' + money(tributeCost), () => paySitDown(n.id), 'net-use')
      sb.disabled = (h.wallet?.cash ?? 0) < tributeCost
      out.push(sb)
    }
    return out
  }
  function warText() {
    const { pair, side, score, leader, winner, target = WAR_TARGET } = nets.war
    if (!pair) return ''
    const [a, b] = pair, sa = score?.[a] ?? 0, sb = score?.[b] ?? 0
    const scoreStr = NET[a].name + ' ' + sa + ' – ' + sb + ' ' + NET[b].name + ' (first to ' + target + ')'
    const trib = nets.tributeActive?.(h.calendar?.total ?? 0)
    const tribStr = trib ? ' Active 48h Turf Tribute from ' + NET[trib.network].name + ': +15% trade prices & safe passage.' : ''
    if (winner) return scoreStr + '. ' + NET[winner].name + ' clinched the week: Monday spoils & 48h Turf Tribute locked in.' + tribStr
    return scoreStr + '. ' + (leader ? NET[leader].name + ' leads and holds two suburbs more until Monday.' : 'Jobs, hits, and turf tag-overs shift the tug-of-war.') + tribStr
  }

  return {
    offers, start, row, standing, warText, use, paySitDown,
    get work() { return work },
    // What the trade, the wash and the toll gates ask.
    fence: () => [0, 0.08, 0.15][levelOf(nets.standing('silk'))],
    scale: () => [0, 0.1, 0.2][levelOf(nets.standing('copper'))],
    atCost: () => nets.standing('line') >= TRUSTED,
    get tollFree() { return nets.standing('line') >= USEFUL },
    wash: () => [0, 0.01, 0.02][levelOf(nets.standing('silk'))],
    tradeBonus: (x = car.x, z = car.z) => nets.tradeBonus?.(x, z, h.calendar?.total ?? 0) ?? 0,
    tribute: () => nets.tributeActive?.(h.calendar?.total ?? 0) ?? null,
    frame(dt) {
      if (escort) escortFrame(dt)
      if ((slow -= dt) > 0) return
      slow = 1
      for (let i = left.length - 1; i >= 0; i--) if (left[i].gone || left[i].dist > 140) { if (!left[i].gone) left[i].remove(); left.splice(i, 1) }
      const fresh = nets.week(weekOf(floor((+h.calendar.date - h.calendar.date.getTimezoneOffset() * 6e4) / 864e5)), { nowHours: h.calendar?.total ?? 0 })
      if (fresh.length) {
        for (const sp of fresh) if (sp.type === 'war-spoils') {
          h.pay?.(sp.payout, 'Turf War Spoils · ' + NET[sp.winner].name, 'crime')
          say(NET[sp.winner].name + ' won the weekly war! Spoils: ' + money(sp.payout) + ' + 48h Turf Tribute (+15% trade prices, safe passage)', 8, { level: 'story' })
        }
        h.netNews(fresh.filter((n) => !n.type.startsWith('war')))
        warTold = false
      }
      if (busy()) return
      if (!warTold && h.played > 600 && h.quiet() && nets.list.some((n) => n.standing !== 0)) { warTold = true; say(warText() + ' Press U', 7) }
      if ((favourAt -= 1) <= 0) {
        const list = nets.list.filter((n) => n.standing >= TRUSTED)
        favourAt = list.length && favour(list[floor(h.random() * list.length)]) ? FAVOUR.every : 45
      }
    },
    heard(name) { if (name === 'hoot' && work) work.hoot = true },
    ended({ job, won: ok }) {
      const w = work, id = job.network ?? w?.o.network
      work = null
      if (w) {
        const kind = w.kind
        if (w.won) {
          if (kind === 'sitdown') {
            const res = nets.sitDown?.(w.o.network, { mode: 'cargo', cargoDelivered: true })
            if (res?.ok) { h.netNews(res.news); say(NET[w.o.network].name + ' accepted the sit-down cargo. The mark is lifted', 6) }
          } else {
            h.netNews(nets.note(kind, { network: w.o.network }))
            if (kind === 'favour' && w.spec) {
              if (w.spec.network === 'ghost') h.nightOut?.inv?.add?.('plates', 1, h.build?.vehicle)
              say(w.spec.done, 6)
            }
          }
        } else if (kind === 'favour') refuse(NET[w.o.network])
        if (w.actor && !w.actor.gone) { if (kind === 'debt' || !w.won) { Object.assign(w.actor, { colour: null, onHit: null }); if (kind === 'debt') w.actor.mode = 'stand' } else w.actor.colour = null; left.push(w.actor) }
      }
      // Any work done for one of the two at war pushes the Best-of-5 Tug-of-War bar.
      if (ok && id && NET[id] && w?.kind !== 'sitdown') {
        const news = nets.help(id)
        if (news.length) { h.netNews(news.filter((n) => !n.type.startsWith('war'))); h.schedule(() => say(warText(), 6), 5000) }
      }
    },
    dispose() { for (const a of left) if (!a.gone) a.remove(); if (escort && !escort.actor.gone) escort.actor.remove() },
  }
}