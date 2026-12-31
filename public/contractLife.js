// The crews' contracts on the road (contracts.js has the plans, crime.js where he is in one): two crews, three parts each,
// the last job, their share, and the other crew's people when he is too much one crew's man.
import { PLANS, FINALES, REST, BENT, SHARE, JEALOUS, APPROACHES, PREP_SPEEDUP, NDLOVU_OP, planFor, createNdlovuOp, payFor, shareOf } from './contracts.js'
import { paths } from './crime.js'
import { TAIL, tailZone } from './networkLife.js'
import { lead, metres, kerb, beyond, createRunaway, point } from './jobkit.js'

const { hypot, max, min, floor, ceil, round } = Math
const ORDER = { vehicle: 12, paint: 7, glow: 0, coat: 4, rims: 3 } // the car somebody over the border wants
const GUARD = { vehicle: 18, paint: 7, glow: 0, tint: 2 }
const LOOK = { near: 25, seconds: 4 } // a unit this close for so long has had a good look

export function createContractLife(h) {
  const { car, crime, say, money, el, button, tags } = h
  let work = null, serial = 0, slow = 0, told = '', offered = false, jealous = h.played - JEALOUS.every / 2
  let approach = 'quiet', prepCut = 0
  const ndlovu = createNdlovuOp()
  const left = []
  const inbox = () => h.features.get('empire')?.inbox
  const blue = () => h.features.get('kss')?.side ?? null
  const busy = () => !!(h.job || h.bust || h.wreck > 0 || h.travelling || h.netSquad || h.mission || h.racing())
  const activePlan = (path) => planFor(path, crime.contracts(path))
  const effectiveWait = (c) => max(0, (c?.until ?? 0) - prepCut - h.played)
  const heatWithApproach = (base, app = approach) => max(1, min(6, base + (APPROACHES[app]?.heatMod ?? 0)))

  // ---- the road ------------------------------------------------------------------------------------------------------------
  async function spot(from, list) {
    for (const d of list) {
      const a = h.place(d)
      if (a && hypot(a.x - from.x, a.z - from.z) > 700 && h.routable(from, a) && (await h.planLeg({ x: from.x, z: from.z }, [a.name, a.x, a.z]).catch(() => null))) return { ...a, area: h.suburbAt(a.x, a.z)?.[0] ?? a.name }
    }
    return null
  }
  const stopOf = (a) => [a.area, a.x, a.z]
  const next = (job, a) => { job.stops.push(stopOf(a)); job.step++; h.routeToStop() }
  const time = (a, b, pace) => 60 + (hypot(a.x - b.x, a.z - b.z) * 1.4) / pace
  // A place to stop at the end of a way, once its streets are here.
  function halt(job, near = 220) {
    const [, x, z] = job.stops[job.step], d = hypot(x - car.x, z - car.z)
    return job.routing || d > near ? null : kerb(h, x, z, { out: -1.3, kinds: [3, 7], blocked: true, reach: 120, length: 20 }) ?? (d < 40 ? { x, z, h: car.h } : null)
  }
  const begin = (w, def) => { work = w; h.closePanel(); h.begin({ kind: 'contract', from: 'crews', limit: 1e6, pay: 0, run: (dt, job) => (work === w ? w.run(dt, job) : null), ...def }) }
  // Has a unit had a good look at the car?
  function looked(w, dt) {
    if (w.seen) return
    const near = h.chase.units.some((u) => u.car && hypot(u.car.x - car.x, u.car.z - car.z) < LOOK.near)
    w.eyes = near ? (w.eyes ?? 0) + dt : max(0, (w.eyes ?? 0) - dt / 4)
    if (w.eyes >= LOOK.seconds) { w.seen = true; say(w.crew === 'syndicate' ? 'They had a good look at that car. They will wait for it at the border' : 'They will know the car the next time', 5) }
  }
  // Driving to a stop and standing there for so many seconds. ready(): '' or why the door stays shut.
  function go(w, dt, job, { seconds = 3, doing, ready = null, name = null }) {
    if (!w.at) w.at = halt(job)
    const n = lead(h, job, 12, w.at), there = n.d < 15 && car.speed < 1.2, no = n.d < 220 && ready ? ready() : ''
    w.clock -= dt
    w.t = there && !no ? (w.t ?? 0) + dt : 0
    if (w.t >= seconds) { w.t = 0; w.at = null; return true }
    w.panel = { text: no || (there ? doing : name ?? job.stops[job.step][0]), meta: there && !no ? 'Stand still' : n.text, left: w.clock, progress: there && !no ? w.t / seconds : n.done }
    return false
  }
  const done = (w) => { w.done = true; h.end(true) }
  const cold = () => (h.chase.heat > 0 ? 'Lose KSS first' : '')

  // Ghost Plates.
  async function lift(o) {
    const a = await spot(car, [2600, 2000, 3400]), b = a && (await spot(a, [3000, 4200, 2200, 5200]))
    if (!b || busy()) return none()
    const w = { ...o, phase: 'go', clock: time(car, a, 10) }
    w.run = (dt, job) => {
      if (w.clock <= 0) return void h.end(false, w.phase === 'go' ? 'The owner came back' : 'The tracker found it first')
      if (w.phase === 'go') {
        if (!w.at) { w.at = halt(job); if (w.at) w.car = h.actors.add({ id: 'contract-car-' + ++serial, name: 'The order', vehicle: ORDER.vehicle, build: { ...h.stock, ...ORDER }, x: w.at.x + Math.sin(w.at.h) * 6, z: w.at.z - Math.cos(w.at.h) * 6, h: w.at.h, colour: '#ffffff', blocks: true }) }
        if (!go(w, dt, job, { seconds: 4, doing: 'The door is opening' })) return w.panel
        const p = w.car.car
        h.lend({ ...h.stock, ...ORDER })
        w.lent = true
        Object.assign(car, { x: p.x, z: p.z, y: p.y, h: p.h, vx: 0, vz: 0, w: 0, speed: 0 })
        w.car.remove()
        Object.assign(w, { phase: 'bring', clock: time(car, b, 11), wait: 7 })
        say('You are in it. Tiny brings yours. The tracker is still on: they will be here in seconds', 6)
        next(job, b)
        return w.panel
      }
      if (w.wait > 0 && (w.wait -= dt) <= 0) { const st = heatWithApproach(2, w.approach); h.chase.raise(st, st); say('There they are', 2) }
      looked(w, dt)
      if (go(w, dt, job, { doing: 'The roller door comes down', name: 'The yard in ' + b.area, ready: cold })) return void done(w)
      return w.panel
    }
    begin(w, { id: 'contract-lift', name: o.step.name, stops: [stopOf(a)], text: o.step.text.replace('{place}', a.area) })
    say(o.step.text.replace('{place}', a.area), 7)
  }
  async function swap(o) {
    const a = await spot(car, [2200, 3000, 1600]), b = a && (await spot(a, [3000, 4000, 2200, 5200]))
    if (!b || busy()) return none()
    const w = { ...o, phase: 'go', clock: time(car, a, 10) }
    w.run = (dt, job) => {
      if (w.clock <= 0) return void h.end(false, 'The yard is shut')
      if (w.phase === 'go') {
        if (!go(w, dt, job, { doing: 'Two plates and a drill' })) return w.panel
        Object.assign(w, { phase: 'bring', clock: time(car, b, 10), far: hypot(b.x - car.x, b.z - car.z) })
        next(job, b)
        say('Plates on the seat. Now drive like somebody\'s mother', 5)
        return w.panel
      }
      if (!w.met && hypot(b.x - car.x, b.z - car.z) < w.far * 0.6 && (w.notes.seen || h.random() < 0.4 * dt)) { w.met = true; h.chase.raise(w.notes.seen ? 2 : 1, 2); say('A patrol turns round behind you. Lose it before the yard', 5) }
      looked(w, dt)
      if (go(w, dt, job, { doing: 'Four screws', name: 'The yard in ' + b.area, ready: cold })) return void done(w)
      return w.panel
    }
    begin(w, { id: 'contract-swap', name: o.step.name, stops: [stopOf(a)], text: o.step.text.replace('{from}', a.area) })
    say(o.step.text.replace('{from}', a.area), 6)
  }
  async function borderRun(o) {
    const b = await spot(car, o.last ? [10500, 9000, 7500, 6000] : [8000, 6500, 9500, 5000]), baseStars = o.last ? FINALES.syndicate.heat : o.notes.seen ? 5 : 3
    const stars = o.last ? baseStars : heatWithApproach(baseStars, o.approach)
    if (!b || busy()) return none()
    const w = { ...o, clock: time(car, b, 11), wait: 4 }
    w.run = (dt, job) => {
      if (w.clock <= 0) return void h.end(false, 'The gate is shut again')
      if (w.wait > 0 && (w.wait -= dt) <= 0) { h.chase.raise(stars, stars); say(stars > 3 && !o.last ? 'They know this car: every road north has a block on it' : 'Kestrels. As promised', 5) }
      const close = () => (h.chase.units.some((u) => u.car && hypot(u.car.x - car.x, u.car.z - car.z) < 35) ? 'Not with them on your bumper' : '')
      if (go(w, dt, job, { seconds: 2, doing: 'A gate, and a man with a torch', name: 'The gate at ' + b.area, ready: close })) { h.chase.clear(); return void done(w) }
      return w.panel
    }
    begin(w, { id: o.last ? 'contract-last' : 'contract-border', name: o.name ?? o.step.name, stops: [stopOf(b)], text: (o.text ?? o.step.text).replace('{place}', b.area), pay: o.pay ?? 0 })
    if (!o.last) { h.lend({ ...h.stock, ...ORDER }); w.lent = true }
    say((o.text ?? o.step.text).replace('{place}', b.area), 7)
  }

  // The Ledger.
  async function find(o) {
    const at = beyond(h, 140, 260, { out: -1.6, kinds: [3, 7], length: 40, blocked: true }), to = at && (await spot(at, [4200, 3400, 5200, 2600]))
    const line = to && (await h.actors.line({ x: at.x, z: at.z }, { x: to.x, z: to.z, name: to.name }).catch(() => null))
    if (!line || busy()) return none()
    const guard = h.actors.add({ id: 'contract-guard-' + ++serial, name: 'The guard car', vehicle: GUARD.vehicle, build: { ...h.stock, ...GUARD }, x: at.x, z: at.z, h: at.h, colour: '#ff6464', edge: true, mode: 'drive', onHit: () => { w.hit = true } })
    const w = { ...o, held: 0, nerve: 0, met: false, wait: TAIL.patience, car: guard }
    w.run = (dt) => {
      const d = hypot(guard.car.x - car.x, guard.car.z - car.z), zone = tailZone(d)
      h.beacon.visible = false
      point(h, guard.car.x, guard.car.z)
      // It drives off when you are near enough to follow, as the cars of the networks do (networkLife.js).
      if (!w.met && ((w.wait -= dt) <= 0 || d < TAIL.meet)) { w.met = true; guard.follow(line, { off: -1.7, pace: 0.55, corner: 0.6, passes: true }); say('The guard car pulls away. Stay behind it', 4) }
      w.nerve = max(0, w.nerve + (zone === 'close' ? dt : -dt * 0.25) + (w.hoot ? 1.5 : 0))
      w.hoot = false
      if (w.nerve > TAIL.nerve / 2 && !w.seen) { w.seen = true; say('He looked at you for a long time. He will bring company', 4) }
      if (zone === 'good') w.held += dt
      if (w.hit || w.nerve >= TAIL.nerve * 1.5) return void h.end(false, 'He knows who you are now')
      if (!w.met) return d > TAIL.lost * 3 ? void h.end(false, 'You lost him') : { text: 'It is still parked. Get behind it', meta: metres(d), left: w.wait, progress: 0 }
      if (d > TAIL.lost) return void h.end(false, 'You lost him')
      if (w.held >= 60 || (guard.arrived && w.held > 35)) return void done(w)
      if (guard.arrived) return void h.end(false, 'He is inside, and you saw half his round')
      return { text: zone === 'close' ? 'Too close: drop back' : zone === 'good' ? 'Just like that' : 'Closer', meta: metres(d) + '  ·  ' + ceil(60 - w.held) + ' s to go', left: null, progress: w.held / 60 }
    }
    const area = h.suburbAt(at.x, at.z)?.[0] ?? at.road
    begin(w, { id: 'contract-find', name: o.step.name, text: o.step.text.replace('{place}', area) })
    say(o.step.text.replace('{place}', area), 7)
  }
  async function remove(o) {
    const at = beyond(h, 120, 240, { out: -1.6, kinds: [3, 7], length: 40, blocked: true })
    if (!at || busy()) return none()
    const baseHeat = o.last ? FINALES.inkabi.heat : o.notes.seen ? 4 : 2
    const heat = o.last || o.ndlovu ? baseHeat : heatWithApproach(baseHeat, o.approach)
    const run = createRunaway(h, { id: 'contract-guard-' + ++serial, name: o.last ? 'The last name' : o.ndlovu ? 'Copper convoy lead' : 'The guard car', vehicle: o.ndlovu ? 3 : GUARD.vehicle, build: { ...h.stock, ...GUARD, ...(o.ndlovu && { vehicle: 3 }) }, x: at.x, z: at.z, h: at.h, colour: '#ff6464', health: o.last ? 14 : o.notes.seen ? 12 : 9, quick: 0.76, onRam: (n) => say(run.down ? 'He is done. Now get away from here' : n + (n === 1 ? ' more good hit' : ' more good hits'), 2, { key: 'contract' }) })
    const w = { ...o, car: run.actor, clock: 260, wait: 9 }
    w.run = (dt) => {
      h.beacon.visible = false
      if (!o.ndlovu && w.wait > 0 && (w.wait -= dt) <= 0) { h.chase.raise(heat, heat); say(o.notes?.seen ? 'He brought company, as he promised' : 'KSS is on the way', 4) }
      if (run.down) {
        if (o.ndlovu || (h.chase.heat <= 0 && !(w.wait > 0))) return void done(w)
        return { text: 'Now lose KSS', meta: 'Nobody goes home with them behind', left: null, progress: 1 }
      }
      point(h, run.car.x, run.car.z)
      if ((w.clock -= dt) <= 0 || run.dist > 700) return void h.end(false, 'He is gone')
      return { text: 'Stop him', meta: metres(run.dist) + '  ·  ' + run.hits + (run.hits === 1 ? ' good hit to go' : ' good hits to go'), left: w.clock, progress: 1 - run.health / run.of }
    }
    begin(w, { id: o.ndlovu ? 'ndlovu-interdict' : o.last ? 'contract-last' : 'contract-remove', name: o.name ?? o.step.name, text: o.text ?? o.step.text, pay: o.pay ?? 0, police: !!o.ndlovu })
    say(o.text ?? o.step.text, 7)
  }
  async function home(o) {
    const a = await spot(car, [2000, 2800, 1500]), b = a && (await spot(a, [4200, 5200, 3400, 2600]))
    if (!b || busy()) return none()
    const w = { ...o, phase: 'go', clock: time(car, a, 9) }
    w.run = (dt, job) => {
      if (w.clock <= 0) return void h.end(false, 'They found another car')
      if (w.phase === 'go') {
        if (!go(w, dt, job, { doing: 'Two doors, no words' })) return w.panel
        Object.assign(w, { phase: 'bring', clock: time(car, b, 10) })
        h.hunters.jammed = h.hunters.blind = 0
        job.hunt = w.notes.seen ? 3 : 2
        h.hunters.raise(job.hunt)
        next(job, b)
        say('They are in. Somebody knows they are. Keep it on the road', 6)
        return w.panel
      }
      if (go(w, dt, job, { seconds: 2, doing: 'They get out. One of them nods', name: 'The gate in ' + b.area })) return void done(w)
      return w.panel
    }
    const text = o.step.text.replace('{from}', a.area).replace('{place}', b.area)
    begin(w, { id: 'contract-home', name: o.step.name, stops: [stopOf(a)], text })
    say(text, 7)
  }
  // KSS Task Force Ndlovu Operation Step 3: Warehouse blitz.
  async function raidWarehouse(o) {
    const b = await spot(car, [5500, 4200, 6800, 3400])
    if (!b || busy()) return none()
    const w = { ...o, clock: time(car, b, 13) }
    w.run = (dt, job) => {
      if (w.clock <= 0) return void h.end(false, 'They cleared out before the Kestrels arrived')
      if (go(w, dt, job, { seconds: 2, doing: 'Task Force Ndlovu moves in', name: 'Warehouse in ' + b.area })) return void done(w)
      return w.panel
    }
    const text = o.step.text.replace('{place}', b.area)
    begin(w, { id: 'ndlovu-raid', name: o.step.name, stops: [stopOf(b)], text, police: true })
    h.hunters.jammed = h.hunters.blind = 0
    h.hunters.raise(o.approach === 'loud' ? 3 : 2)
    say(text, 7)
  }
  const none = () => (busy() ? null : say('No good street for this round here. Try from another part of town', 4))
  const DO = { lift, swap, border: borderRun, find, remove, home, recon: find, interdict: remove, raid: raidWarehouse }

  // ---- what he can press -------------------------------------------------------------------------------------------------------
  let starting = false
  async function start(o) {
    if (starting) return
    if (busy()) return h.sayNow('Finish this first', 3)
    if (h.chase.heat > 0) return h.sayNow('Lose KSS first', 3)
    starting = true
    h.closePanel()
    try { await (o.last ? (o.crew === 'syndicate' ? borderRun(o) : remove(o)) : DO[o.step.id](o)) } finally { starting = false }
  }
  function part() {
    const c = crime.contract
    if (!c || effectiveWait(c) > 0) return
    const P = activePlan(c.path)
    return start({ crew: c.path, plan: P, approach, step: P.steps[c.step], notes: c.notes })
  }
  function ndlovuPart() {
    if (!ndlovu.active || ndlovu.until > h.played) return
    const step = ndlovu.currentStep
    return start({ crew: 'ndlovu', ndlovu: true, approach: ndlovu.approach, step, notes: { seen: false } })
  }
  function speedUp() {
    const c = crime.contract
    if (!c || effectiveWait(c) <= 0) return false
    if (!h.charge?.(PREP_SPEEDUP.cost, 'Speed up contract prep', 'people')) { say('Need ' + money(PREP_SPEEDUP.cost) + ' to speed up prep', 3); return false }
    prepCut += PREP_SPEEDUP.cut
    h.stage?.play?.('cash', 0.4, 1)
    say('Contacts worked overtime: prep cut by ' + round(PREP_SPEEDUP.cut / 60) + ' minutes', 4)
    return true
  }
  const last = (path) => start({ crew: path, last: true, notes: { seen: false }, name: FINALES[path].name, text: FINALES[path].text, pay: FINALES[path].pay })
  const mins = (s) => ceil(s / 60) + ' min'

  function row(title, text, list, fn, off = false) { const b = button('', fn); b.append(el('strong', '', title), el('small', '', text), tags(list)); b.disabled = off; b.classList.add('ct-row'); return b }
  // The top of a crew's own page on the job board.
  function page(path) {
    if (crime.rank(path) < paths[path].ranks.length - 1) return []
    const P = activePlan(path), c = crime.contract, stars = crime.stars(path), out = [el('h3', 'rw-sec', 'Contracts')], shut = crime.closed(path, h.played)
    out.push(el('p', '', '★'.repeat(stars) + '☆'.repeat(5 - stars) + '  ·  ' + crime.contracts(path) + ' done. ' + (crime.contracts(path) ? 'Your share: ' + money(shareOf(crime.contracts(path))) + ' every ' + SHARE.every / 60 + ' minutes of driving.' : 'After the first one you get a share of what they earn.')))
    if (c?.path === path) {
      const list = el('div', 'ct-plan')
      P.steps.forEach((s, i) => {
        const r = el('div', i < c.step ? 'done' : i === c.step ? 'now' : '')
        r.append(el('b', '', i < c.step ? '✓' : String(i + 1)), el('strong', '', s.name), el('small', '', s.plan))
        list.append(r)
      })
      out.push(list)
      if (c.step === 0) {
        const appRow = el('div', 'rw-actions')
        for (const a of Object.values(APPROACHES)) {
          const ab = button((approach === a.id ? '✓ ' : '') + a.name, () => { approach = a.id; h.jobBoard(path) }, approach === a.id ? 'rw-main' : '')
          appRow.append(ab)
        }
        out.push(el('p', '', 'Approach (' + APPROACHES[approach].name + '): ' + APPROACHES[approach].text), appRow)
      }
      const notes = [c.notes.seen && (path === 'syndicate' ? 'KSS has seen the car: expect roadblocks at the end.' : 'He has seen you: expect company.'), c.notes.bent && 'It came in bent: a fifth off the pay.', c.notes.missed && 'One part went wrong: a tenth off. Another one, and they find somebody else.'].filter(Boolean)
      if (notes.length) out.push(el('p', '', notes.join(' ')))
      const wait = effectiveWait(c)
      out.push(row('Part ' + (c.step + 1) + ': ' + P.steps[c.step].name.toLowerCase(), wait > 0 ? 'They call when it is time.' : 'It is time.', [['pay', money(payFor(stars, { ...c.notes, approach })) + ' for all three'], ['', wait > 0 ? 'in ' + mins(wait) : 'part ' + (c.step + 1) + ' of 3']], part, wait > 0))
      if (wait > 0) out.push(row('Speed up prep', 'Pay your crew contacts to move the gear ahead of schedule (−' + round(PREP_SPEEDUP.cut / 60) + ' min).', [['', money(PREP_SPEEDUP.cost)]], () => { if (speedUp()) h.jobBoard(path) }, h.wallet.cash < PREP_SPEEDUP.cost))
    } else if (crime.lastJob(path)) out.push(row(FINALES[path].name, FINALES[path].text + ' There is only one of these.', [['pay', money(FINALES[path].pay)], ['risk', FINALES[path].heat + ' stars'], ['', 'and a paint nobody sells']], () => last(path)))
    if (!c && !crime.lastJob(path)) out.push(row(P.name, P.says, [['pay', money(payFor(stars, { approach }))], ['', 'three parts, ' + REST / 60 + ' min between them'], ['risk', 'the other crew shuts its door for an hour']], () => { prepCut = 0; crime.sign(path, h.played); told = path + 0 + 0; say(P.from + ': “Good. Then we start tonight.”', 4); h.jobBoard(path) }, shut > 0))
    if (shut > 0 && !c) out.push(el('p', '', 'They have heard who you work for. Try again in ' + mins(shut) + '.'))
    if (c && c.path !== path) out.push(el('p', '', 'You signed with ' + paths[c.path].crew + '. One contract at a time.'))
    out.push(el('h3', 'rw-sec', 'Jobs'))
    return out
  }

  function finish(w) {
    if (w.ndlovu) {
      const r = ndlovu.completeStep(max(h.played, ndlovu.until))
      if (!r) return
      if (!r.finished) return say('Task Force Ndlovu: Part ' + r.step + ' of 3 complete. Colonel Dlamini calls in ' + REST / 60 + ' min', 6)
      h.pay(r.pay, NDLOVU_OP.name, 'police')
      blue()?.once?.('ndlovu-op-done')
      h.deeds?.add?.('ndlovu-op-done')
      h.cards.honour(NDLOVU_OP.name, 'KSS Task Force Interceptor unlocked  ·  ' + money(r.pay), 'gold', 7)
      return say('Task Force Ndlovu Operation complete! ' + money(r.pay) + ' & exclusive Interceptor livery earned', 8, { level: 'story' })
    }
    const c = crime.contract, effPlayed = c ? max(h.played, c.until) : h.played
    const path = w.crew, other = w.plan ?? activePlan(path), r = crime.part(effPlayed, { seen: !!w.seen, bent: w.isBent })
    prepCut = 0
    if (!r) return
    if (!r.pay) return say('Part ' + r.step + ' of 3 is done. ' + other.from + ' calls in ' + REST / 60 + ' minutes', 6)
    const finalPay = payFor(max(0, r.stars - (r.up ? 1 : 0)), { ...r.notes, approach: w.approach ?? approach })
    h.pay(finalPay, other.name + '  ·  ' + paths[path].crew, 'crews')
    h.netNews(h.nets.note('cargo', { network: other.network }))
    h.cards.honour(r.up ? '★'.repeat(r.stars) : 'Contract done', paths[path].crew)
    say(other.name + ': all three  ·  ' + money(finalPay) + (r.up ? '  ·  a star with ' + paths[path].crew : '') + (crime.contracts(path) === 1 ? '  ·  from now on you get a share' : ''), 8, { level: 'story' })
    if (crime.lastJob(path)) h.schedule(() => h.cases.text(other.from, 'There is one job left. One. Come to the board when you are ready, and wash your hands first.'), 9000)
  }

  return {
    page, part, ndlovuPart, ndlovu, speedUp, last, start,
    get approach() { return approach }, set approach(v) { if (APPROACHES[v]) approach = v },
    get work() { return work },
    frame(dt) {
      if ((slow -= dt) > 0) return
      slow = 1
      for (let i = left.length - 1; i >= 0; i--) if (left[i].gone || left[i].dist > 140) { if (!left[i].gone) left[i].remove(); left.splice(i, 1) }
      if (busy()) return
      const share = crime.share(h.played)
      if (share.length) { const n = share.reduce((a, x) => a + x.n, 0); h.pay(n, 'Your share  ·  ' + share.map((x) => paths[x.path].crew).join(' and '), 'crews') }
      const c = crime.contract
      if (c && effectiveWait(c) <= 0 && told !== c.path + c.step + c.notes.missed && h.quiet()) {
        told = c.path + c.step + c.notes.missed
        const P = activePlan(c.path), s = P.steps[c.step]
        inbox()?.put({ key: 'contract', from: P.from, wait: 200, ok: () => crime.contract?.step === c.step && effectiveWait(crime.contract) <= 0, text: 'Part ' + (c.step + 1) + '. ' + s.name + '. ' + s.plan, replies: [{ label: 'Now.', fn: part }, { label: 'Later. It is on the job board.' }] })
      }
      // Who is at the top and has never signed hears of it, once a visit.
      if (!c && !offered && h.quiet()) {
        const p = Object.keys(PLANS).find((x) => crime.rank(x) >= paths[x].ranks.length - 1 && !crime.contracts(x) && !crime.closed(x, h.played))
        if (p) { offered = true; const P = activePlan(p); inbox()?.put({ key: 'contract', from: P.from, wait: 300, ok: () => !crime.contract, text: P.says + ' ' + money(payFor(0)) + ', when all three are done.', replies: [{ label: 'Show me the plan.', fn: () => h.jobBoard(p) }, { label: 'Not now.' }] }) }
      }
      // Too much one crew's man: the other one comes round, once an evening.
      if (h.hour >= JEALOUS.from && h.hour < JEALOUS.to && h.played - jealous > JEALOUS.every && h.quiet() && !h.chase.heat) {
        const p = Object.keys(PLANS).find((x) => crime.stars(x) >= JEALOUS.stars && !crime.stars(PLANS[x].other === 'ledger' ? 'inkabi' : 'syndicate'))
        if (p) { jealous = h.played; h.netNews([{ type: 'squad', network: PLANS[p].other, level: 2 }]) }
      }
    },
    heard(name) { if (name === 'hoot' && work) work.hoot = true },
    // Before the card: how the car he brought looks.
    ending({ won, job }) {
      const w = work
      if (!w) return
      if (w.ndlovu) return
      // Only where somebody looks at the car, or sits in it.
      w.isBent = won && ['lift', 'border', 'home'].includes(w.step?.id) && car.damage > BENT.over
      if (w.isBent) say('They walk round the car. Nobody says anything', 4)
      if (!won || w.last) return
      const P = w.plan ?? activePlan(w.crew)
      const n = P.steps.indexOf(w.step) + 1, notes = { ...w.notes, bent: w.notes.bent || w.isBent, approach: w.approach ?? approach }
      job.head = n < 3 ? 'Part ' + n + ' of 3 is done' : 'All three are done'
      job.rows = [[n < 3 ? 'Pay after part 3' : 'For all three', money(payFor(crime.stars(w.crew), notes)), 'good'], ...(w.isBent ? [['The car came in bent', '-20%', 'bad']] : []), ...(w.seen ? [[w.crew === 'syndicate' ? 'KSS saw the car' : 'He saw you', 'Expect company', 'bad']] : [])]
    },
    ended({ won }) {
      const w = work
      if (!w) return
      work = null
      if (w.lent) h.lend(null)
      if (w.car && !w.car.gone) { Object.assign(w.car, { colour: null, onHit: null }); left.push(w.car) }
      if (w.ndlovu) {
        if (w.done) finish(w)
        else { ndlovu.failStep(h.played); say('Colonel Dlamini: “Regroup and try again in ten minutes.”', 6) }
        return
      }
      if (w.last) {
        if (!w.done || !crime.finish(w.crew)) return say('They wait for another night. So can you', 4)
        h.cards.honour(FINALES[w.crew].name, paths[w.crew].crew)
        h.playScene(FINALES[w.crew].scene, { wait: 5000 })
        say('A paint nobody sells is yours now: F3, Paint finish', 8, { level: 'story' })
      } else if (w.done) finish(w)
      else say(crime.missed(h.played) ? (w.plan ?? activePlan(w.crew)).from + ': “Once more. In ten minutes. Then I ask somebody else.”' : (w.plan ?? activePlan(w.crew)).from + ': “We found somebody else for the rest of it.”', 6)
    },
    jobs({ tags }) {
      if (h.mission) return null
      const c = crime.contract, rows = [], out = []
      if (c) {
        const wait = effectiveWait(c), P = activePlan(c.path), s = P.steps[c.step]
        rows.push(row(paths[c.path].crew + ': ' + s.name, s.plan, [['pay', money(payFor(crime.stars(c.path), { ...c.notes, approach })) + ' for all three'], ['', wait > 0 ? 'in ' + mins(wait) : 'part ' + (c.step + 1) + ' of 3']], part, wait > 0))
      } else for (const p of Object.keys(PLANS)) if (crime.rank(p) >= paths[p].ranks.length - 1) {
        const P = activePlan(p)
        rows.push(row(paths[p].crew + ': ' + (crime.lastJob(p) ? FINALES[p].name : P.name), crime.lastJob(p) ? FINALES[p].text : P.says, [['pay', money(crime.lastJob(p) ? FINALES[p].pay : payFor(crime.stars(p), { approach }))]], () => h.jobBoard(p)))
      }
      if (rows.length) out.push({ tab: 'crime', title: 'Contracts', first: true, at: 20, rows })
      const b = blue()
      if (b?.joined && b.rank() >= NDLOVU_OP.minRank) {
        const nRows = []
        if (ndlovu.active) {
          const w = max(0, ndlovu.until - h.played), st = ndlovu.currentStep
          nRows.push(row(NDLOVU_OP.name + ': ' + st.name, st.plan, [['pay', money(NDLOVU_OP.pay)], ['', w > 0 ? 'in ' + mins(w) : 'part ' + (ndlovu.step + 1) + ' of 3']], ndlovuPart, w > 0))
          if (w > 0) nRows.push(row('Expedite Ndlovu briefing', 'Use KSS priority clearance (−15 min wait).', [['', money(PREP_SPEEDUP.cost)]], () => { if (h.charge?.(PREP_SPEEDUP.cost, 'Ndlovu priority prep', 'people')) { ndlovu.speedUp(h.played); h.jobBoard('kss') } }, h.wallet.cash < PREP_SPEEDUP.cost))
        } else {
          nRows.push(row(NDLOVU_OP.name, NDLOVU_OP.says, [['pay', money(NDLOVU_OP.pay)], ['', '3-part KSS operation'], ['', 'Interceptor livery']], () => { ndlovu.start(b.rank(), approach, h.played); say('Colonel Dlamini: “Task Force Ndlovu is green. Part 1 is on the board.”', 5); h.jobBoard('kss') }))
        }
        out.push({ tab: 'kss', title: 'Task Force Ndlovu', first: true, at: 15, rows: nRows })
      }
      return out.length ? out : null
    },
    dispose() { if (work?.lent) h.lend(null); for (const a of left) if (!a.gone) a.remove() },
  }
}