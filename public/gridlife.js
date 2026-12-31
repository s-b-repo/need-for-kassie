// Load-shedding on the street (grid.js has the table, gridwork.js the numbers of the work): what the phone and the HUD say
// about it, the layer on the Tab map, the page in the papers, and the work there is because the lights are out.
import { BLOCKS, SLOT, SLOTS, clock, trading } from './grid.js'
import { WORK, substations, nearest, dieselPay, inverterPay, clinicsFrom, secondsLeft, createDrums, createBatteryPack, createWatch, createStripping } from './gridwork.js'
import { repairBarsData, drawRepairBars } from './powermap.js'
import { lead, metres, beyond, createRunaway } from './jobkit.js'

const { hypot, round, floor, ceil, max, min } = Math
const DARK = '#ffb02e', SOON = '#7fb2ff'
const COPPER = 'copper' // networks.js
const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)

export function createGridLife(h) {
  if (h.mission) return null
  const { car, mains, el, money } = h
  let wait = 0, quiet = 0, first = true, yards = null, clinics = null, serial = 0, work = null, place = null, query = '', pingQuiet = -1e9, genCheck = 0, generatorNear = null
  const stay = [] // bakkies that gave up: they stand there until he has driven off
  const name = (b) => 'Block ' + (b + 1)
  const span = (o) => clock(o.from) + ' to ' + clock(o.to)
  const now = () => h.calendar.total
  const yardsNow = () => (yards ??= h.barriers?.powerLines ? substations(h.barriers.powerLines) : null) ?? []
  const clinicsNow = () => (clinics ??= clinicsFrom(h.manifest?.pois ?? []))

  // ---- what is said ------------------------------------------------------------------------------------------------
  function pingBlackoutWork(block) {
    if (h.racing() || busy() || h.now < pingQuiet || h.controls.loadShed !== 'auto') return
    const order = ['inverter', 'diesel', 'guard', 'strip']
    for (const kind of order) {
      const at = offer[kind]()
      if (!at) continue
      const W = WORK[kind], km = (at.d * 1.3) / 1000
      const pay = kind === 'diesel' ? dieselPay(km) : kind === 'inverter' ? inverterPay(km) : W.pay
      pingQuiet = h.now + 90
      const where = at.name || suburb(at.x, at.z)
      h.cases?.text?.(
        'Power Dispatch',
        name(block) + ' just dropped dark. Urgent run: ' + W.name + ' to ' + where + ' (' + metres(at.d) + ', ' + money(pay) + ').',
        [{ id: 'take', text: 'Take ' + W.name }, { id: 'skip', text: 'Not now' }],
        (ans) => { if (ans === 'take') take(kind) },
      )
      h.say('Blackout job nearby: ' + W.name + ' · ' + money(pay) + ' (check phone or Jobs)', 5)
      return
    }
  }
  function tell(news) {
    for (const n of news) {
      // Driving along a border between two blocks is not news every time.
      if (n.moved) { if (n.same || h.now < quiet) continue; quiet = h.now + 45 }
      if (n.name === 'coming') h.say(n.stage > n.was ? 'Stage ' + n.stage + ' from ' + clock(n.at) + '  ·  more blocks go off' : n.stage ? 'Down to stage ' + n.stage + ' from ' + clock(n.at) : 'Load-shedding is suspended from ' + clock(n.at), 5)
      if (n.name === 'stage') h.say(n.stage ? 'Stage ' + n.stage + ' now  ·  ' + h.grid.label.split('  ·  ').slice(1).join('  ·  ') : 'Load-shedding is suspended. For now', 5)
      if (n.name === 'soon' && !h.racing()) h.cases.text('Block WhatsApp group', name(n.block) + ' goes off in ten minutes: ' + span(n) + '. Charge your phones. Robots will be out.')
      if (n.name === 'off' && !n.same) {
        h.cue('loadshed-dark')
        h.say(n.why === 'cable' ? name(n.block) + ' is dark: a cable is gone. Back at ' + clock(n.to) : (n.moved ? 'You are in ' + name(n.block) + ', and it is off until ' : name(n.block) + ' goes off  ·  until ') + clock(n.to) + (first ? '. Every robot out is a four-way stop, and nobody sees far' : ''), first ? 8 : 5)
        first = false
        if (!n.moved) pingBlackoutWork(n.block)
      }
      if (n.name === 'on' && !n.same) { h.cue('loadshed-on'); h.say(n.moved ? 'The lights are on in ' + name(n.block) : 'The power is back in ' + name(n.block), 4) }
    }
  }

  // ---- the work ----------------------------------------------------------------------------------------------------
  const busy = () => h.job || h.bust || h.wreck > 0 || h.travelling || h.netSquad
  const suburb = (x, z) => mains.suburbAt(x, z) || 'the veld'
  // A club in the dark that has no diesel: far enough to be a drive, near enough to be there in time.
  function club() {
    const W = WORK.diesel
    return nearest(h.nightOut?.within(car.x, car.z, W.far) ?? [], car.x, car.z, { from: W.near, to: W.far, ok: (p) => {
      if (p.kind !== 'club' && p.kind !== 'tavern' && p.kind !== 'pub') return false
      const b = h.blockAt(p.x, p.z)
      if (!mains.real(b) || trading(p.kind, p.x, p.z, false) === 'generator' || mains.resting('diesel:' + round(p.x) + ',' + round(p.z))) return false
      return secondsLeft(mains.outage(b), now()) > W.spare + hypot(p.x - car.x, p.z - car.z) / 9
    } })
  }
  const yard = (W, tag) => nearest(yardsNow(), car.x, car.z, { from: W.near, to: W.far, ok: (s) => {
    const b = h.blockAt(s.x, s.z)
    return mains.real(b) && !mains.resting(tag + ':' + b)
  } })
  function clinic() {
    const W = WORK.inverter
    const list = clinicsNow()
    const hit = nearest(list, car.x, car.z, { from: W.near, to: W.far, ok: (p) => {
      const b = h.blockAt(p.x, p.z)
      if (!mains.real(b) || mains.resting('inverter:' + p.id)) return false
      return secondsLeft(mains.outage(b), now()) > W.spare + hypot(p.x - car.x, p.z - car.z) / 11
    } })
    if (hit) return hit
    // Fallback when a synthetic map has no hospital POIs: pick a dark suburb clinic.
    const fallback = (h.manifest?.places ?? []).map(([nm, , x, y]) => ({ id: nm, name: nm + ' Clinic', kind: 'hospital', x, z: -y }))
    return nearest(fallback, car.x, car.z, { from: W.near, to: W.far, ok: (p) => {
      const b = h.blockAt(p.x, p.z)
      return mains.real(b) && !mains.resting('inverter:' + p.id) && secondsLeft(mains.outage(b), now()) > W.spare
    } })
  }
  // What the board offers now. Looked up when it is opened, and again when it is taken.
  const offer = { diesel: club, guard: () => yard(WORK.guard, 'guard'), strip: () => (mains.resting('strip') ? null : yard(WORK.strip, 'strip')), inverter: clinic }

  function take(kind) {
    if (busy()) return
    const at = offer[kind]()
    if (!at) return h.sayNow('Too late: the lights are back on there', 3)
    h.closePanel()
    if (h.chase.heat > 0) return h.sayNow('Lose the KSS first', 3)
    const b = h.blockAt(at.x, at.z), W = WORK[kind], km = at.d * 1.3 / 1000
    work = { b, at, W }
    // Nobody can switch a yard back on while its fence is open: the block stays off as long as this can take.
    if (kind === 'guard' || kind === 'strip') mains.cut(b, max(mains.outage(b).to - now(), (90 + (W.hold ?? W.work) + at.d / 6) / 150))
    ;({ diesel, guard, strip, inverter })[kind](work, km)
  }
  const begun = (w, def) => h.begin({ id: w.W.id, name: w.W.name, kind: 'grid', pace: 13, from: 'jobs', limit: 1e6, run: (dt, job) => (work === w ? w.run(dt, job) : null), ...def })
  const here = (job, near) => { const s = job.stops[job.step]; return !job.routing && hypot(s[1] - car.x, s[2] - car.z) < near }
  const next = (job, stop) => { job.stops.push(stop); job.step++; h.routeToStop() }

  function diesel(w, km) {
    const { at, W, b } = w, drums = createDrums(), pay = dieselPay(km), pump = pumpNear()
    w.pay = pay
    let hurt = car.damage, loaded = !pump
    const to = ['The ' + at.kind + ' in ' + suburb(at.x, at.z), at.x, at.z]
    w.run = (dt, job) => {
      const left = secondsLeft(mains.outage(b), now()), n = lead(h, job)
      if (!loaded && here(job, 16) && car.speed < 1.5) {
        loaded = true
        hurt = car.damage
        h.say(plural(W.drums, 'drum') + ' of diesel on the back. Every crash costs you one', 5)
        next(job, to)
        return { text: 'Loading the drums', meta: '', left, progress: 0 }
      }
      if (loaded) {
        if (drums.bump(car.damage - hurt)) h.say(drums.left ? 'A drum went over the back  ·  ' + drums.left + ' left' : 'The last drum is in the gutter', 4)
        hurt = car.damage
        job.pay = round((pay * drums.share) / 10) * 10
        if (!drums.left) return void h.end(false, 'No diesel left to deliver')
        if (here(job, 16) && car.speed < 1.5) {
          mains.rest('fuel:' + round(at.x) + ',' + round(at.z), left / 150)
          mains.rest('diesel:' + round(at.x) + ',' + round(at.z), W.rest)
          h.say('The generator coughs, and the whole street hears the bass come back', 5)
          return void h.end(true)
        }
      }
      return { text: loaded ? to[0] : 'Fill the drums at the pumps', meta: n.text + '  ·  ' + plural(drums.left, 'drum'), left, progress: n.done }
    }
    begun(w, { pay, stops: [pump ? ['The pumps', pump.x, pump.z] : to], text: 'Five drums of diesel for a dancefloor in the dark. When the power is back, nobody needs them.' })
  }
  // The nearest filling station on the streets that are here: with none about, the drums are in the car already.
  function pumpNear() {
    let best = null, near = 900
    for (const p of h.barriers?.blocks?.(car.x, car.z, 900) ?? []) if (p.kind === 'fuel') { const d = hypot(p.x - car.x, p.z - car.z); if (d < near) { near = d; best = p } }
    const r = best && h.city.nearestRoad(best.x, best.z, 40, (e) => !e.dead && e.kind < 8)
    return r && { x: r.x, z: r.z }
  }

  function guard(w) {
    const { at, W, b } = w, watch = createWatch({ random: h.random }), raiders = []
    let on = false, told = 0, far = 0
    w.clear = () => { for (const r of raiders) if (!r.actor.gone) stay.push(r) }
    async function send() {
      const post = w.post, from = beyond({ car: post, F: h.F, city: h.city, random: h.random }, 170, 330)
      const line = from && (await h.actors.line({ x: from.x, z: from.z }, { x: post.x, z: post.z, name: '' }).catch(() => null))
      if (work !== w || !from) return
      const r = createRunaway(h, { id: 'grid-raider-' + ++serial, name: 'Copper Kings', build: { ...h.stock, vehicle: 3, paint: serial % 6, glow: 0 }, x: from.x, z: from.z, h: from.h, colour: '#f0913c', health: W.health, quick: 0.7,
        onRam: (n) => h.say(n > 0 ? 'They feel it  ·  ' + plural(n, 'more good hit') : 'That bakkie is finished', 2.5, { key: 'raider' }) })
      if (line) r.drive(line, { pace: 0.75 })
      raiders.push(r)
      h.say('A bakkie without lights is coming for the cable. Ram it', 4)
    }
    w.run = (dt, job) => {
      const left = secondsLeft(mains.outage(b), now()), n = lead(h, job, 40)
      if (!on) {
        if (here(job, 45)) {
          on = true
          const s = job.stops[job.step]
          w.post = { x: s[1], z: s[2] }
          h.say('Three minutes. Stay near the yard, and keep the bolt cutters away from it', 6)
        }
        return { text: 'The substation in ' + suburb(at.x, at.z), meta: n.text, left, progress: 0 }
      }
      const away = hypot(w.post.x - car.x, w.post.z - car.z), near = away < W.reach
      let cutting = 0
      for (const r of raiders) if (!r.down && hypot(r.car.x - w.post.x, r.car.z - w.post.z) < 32 && r.car.speed < 4) { cutting++; if (r.actor.mode === 'line' && r.actor.arrived) r.actor.hazard = true }
      const s = watch.frame(dt, { near, cutting })
      for (let i = 0; i < s.send; i++) send()
      if (!near && (far -= dt) <= 0) { far = 12; h.say('Back to the yard: nobody is watching it', 3) }
      if (cutting && (told -= dt) <= 0) { told = 9; h.say('They are at the cable!', 3, { level: 'alarm' }) }
      if (s.lost) { mains.stretch(b, SLOT); h.syncGrid(); return void h.end(false, 'The cable is gone. ' + name(b) + ' stays dark until ' + clock(mains.outage(b)?.to ?? now())) }
      if (s.done) {
        mains.rest('guard:' + b, W.rest)
        mains.restore(b)
        h.syncGrid()
        h.say('A click, a hum, and ' + name(b) + ' has its lights back', 6)
        return void h.end(true)
      }
      return { text: cutting ? 'They are cutting. Ram them' : near ? 'Guard the substation' : 'Go back to the yard', meta: 'Cable ' + ceil(s.cable * 100) + '%' + (near ? '' : '  ·  ' + metres(away)), left: s.left, progress: 1 - s.left / W.hold }
    }
    begun(w, { pay: W.pay, stops: [['The substation', at.x, at.z]], text: 'The alarm at the yard died with the power. Be the alarm.' })
  }

  function strip(w) {
    const { at, W, b } = w, saw = createStripping()
    let done = false
    w.run = (dt, job) => {
      const n = lead(h, job, done ? 14 : 30)
      if (!done) {
        const near = here(job, W.reach), s = saw.frame(dt, { still: near && car.speed < 0.8 })
        if (s.cut) { h.thump(0.35); if (!s.done) h.say(plural(s.pieces, 'length') + ' of cable on the back  ·  ' + (W.pieces - s.pieces) + ' to go', 2.5, { key: 'strip' }) }
        if (s.done) {
          done = true
          mains.rest('strip', W.rest)
          mains.stretch(b, SLOT)
          h.syncGrid()
          h.chase.raise(W.stars, W.stars)
          h.say(name(b) + ' stays dark until ' + clock(mains.outage(b)?.to ?? now()) + ', and somebody saw your number plate. To the scrapyard!', 7)
          const p = h.place(W.away) ?? { name: suburb(car.x, car.z), x: car.x, z: car.z }
          next(job, ['The scrapyard in ' + p.name, p.x, p.z])
        }
        return { text: near ? 'Stand still while they cut' : 'The substation in ' + suburb(at.x, at.z), meta: near ? s.left + ' s' : n.text, left: done ? null : secondsLeft(mains.outage(b), now()), progress: s.share }
      }
      w.out = (w.out ?? 0) + dt
      if (here(job, 18) && car.speed < 1.5) return void h.end(true)
      return { text: job.stops[job.step][0], meta: n.text, left: max(0, 420 - w.out), progress: n.done }
    }
    begun(w, { pay: W.pay, network: COPPER, stops: [['The substation', at.x, at.z]], text: 'A yard in the dark, its alarm dead. The Copper Kings weigh what you bring, and a whole block sits without power for it.' })
  }

  function inverter(w, km) {
    const { at, W, b } = w, pack = createBatteryPack(), pay = inverterPay(km)
    w.pay = pay
    let hurt = car.damage, elapsed = 0
    const limit = min(W.timer, max(75, secondsLeft(mains.outage(b), now())))
    const to = [at.name || ('Clinic in ' + suburb(at.x, at.z)), at.x, at.z]
    w.run = (dt, job) => {
      elapsed += dt
      const left = max(0, min(limit - elapsed, secondsLeft(mains.outage(b), now()))), n = lead(h, job)
      if (pack.bump(car.damage - hurt)) h.say(pack.left ? 'Hard hit cracked a lithium cell  ·  ' + pack.left + '/' + W.cells + ' intact' : 'The inverter pack shorted out!', 4)
      hurt = car.damage
      job.pay = round((pay * pack.share) / 10) * 10
      if (!pack.left) return void h.end(false, 'The inverter pack shorted out on impact')
      if (left <= 0) return void h.end(false, 'The clinic backup UPS ran dry')
      if (here(job, 22) && car.speed < 2.2) {
        mains.rest('inverter:' + at.id, W.rest)
        h.say('Backup inverter wired in! ' + to[0] + ' stays lit through the cut', 6)
        return void h.end(true)
      }
      return { text: to[0], meta: n.text + '  ·  ' + pack.left + '/' + W.cells + ' cells', left, progress: n.done }
    }
    begun(w, { pay, stops: [to], text: 'Emergency lithium inverter pack for ' + to[0] + ' before its backup UPS dies. Drive fast, hit nothing.' })
  }

  function card(kind, button, tags) {
    const at = offer[kind](), W = WORK[kind], b = button('', () => take(kind))
    b.append(el('strong', '', W.name))
    if (!at) {
      b.disabled = true
      const o = near()
      b.append(el('small', '', o ? 'Nothing for it near here now. ' + name(o.b) + ', ' + metres(o.d) + ' away, goes off ' + clock(o.from) + ' to ' + clock(o.to) + '.' : h.controls.loadShed !== 'auto' ? 'Only there when load-shedding is on auto.' : 'No block near here goes off today.'))
      return b
    }
    const x = h.blockAt(at.x, at.z), left = mains.outage(x), where = at.name || suburb(at.x, at.z)
    b.append(el('small', '', { diesel: 'The ' + at.kind + ' in ' + where + ' is dark and full of people. Bring five drums of diesel before the power is back. Every crash costs you one.',
      guard: 'The substation in ' + where + ' has no alarm while it is off. Keep the cable thieves away from it for three minutes, and ' + name(x) + ' gets its lights back early.',
      strip: 'Cut the cable out of the yard in ' + where + ' for the Copper Kings and bring it to a scrapyard. ' + name(x) + ' stays dark two hours longer.',
      inverter: where + ' is running on dying backup batteries. Rush a lithium inverter pack across before the UPS fails.' }[kind]),
      tags([['pay', money(kind === 'diesel' ? dieselPay(at.d * 1.3 / 1000) : kind === 'inverter' ? inverterPay(at.d * 1.3 / 1000) : W.pay)], ['', metres(at.d)], ['', name(x) + '  ·  off until ' + clock(left.to)], ['', h.clockText(secondsLeft(left, now())) + ' left'], kind === 'strip' && ['risk', '★'.repeat(W.stars)]]))
    return b
  }
  // The next block within reach to go off, when nothing is dark now.
  let blocksNear = null
  function near() {
    blocksNear = new Map()
    for (const [, , x, y] of h.manifest.places) { const d = hypot(x - car.x, -y - car.z); if (d < 9000) { const b = h.blockAt(x, -y); if (!(blocksNear.get(b) < d)) blocksNear.set(b, d) } }
    let best = null
    for (const [b, d] of blocksNear) { const o = mains.next(b, now(), 20); if (o && (!best || o.from < best.from)) best = { ...o, b, d } }
    return best
  }

  // ---- the papers and the map --------------------------------------------------------------------------------------
  const hours = (rows) => (rows.length ? rows.map(([a, b]) => clock(a) + ' to ' + (b >= 24 ? '24:00' : clock(b))).join(', ') : 'On all day')
  function sheet() {
    const day = floor(now() / 24), at = now() - day * 24, mine = h.blockAt(car.x, car.z), box = el('div', 'rw-shed'), looked = place && place.block
    box.setAttribute('role', 'table')
    box.setAttribute('aria-label', 'Load-shedding today by block')
    const head = el('div', 'head')
    head.append(el('span', '', ''), ...Array.from({ length: SLOTS }, (_, i) => el('span', floor(at / SLOT) === i ? 'now' : '', String(i * SLOT).padStart(2, '0'))))
    box.append(head)
    for (let b = 0; b < BLOCKS; b++) {
      const row = el('div', b === mine ? 'mine' : b === looked ? 'looked' : ''), rows = mains.table(b, day)
      row.append(el('span', '', name(b)))
      for (let i = 0; i < SLOTS; i++) {
        const off = rows.some(([x, y]) => x < (i + 1) * SLOT - 0.01 && y > i * SLOT + 0.01), c = el('span', (off ? 'off' : '') + (floor(at / SLOT) === i ? ' now' : ''))
        c.title = name(b) + ', ' + clock(i * SLOT) + ': ' + (off ? 'off' : 'on')
        row.append(c)
      }
      row.setAttribute('aria-label', name(b) + ': ' + hours(rows))
      box.append(row)
    }
    return box
  }
  function lineFor(label, b) {
    const row = el('div', 'rw-line'), o = mains.outage(b), day = floor(now() / 24)
    row.append(el('span', '', label + '  ·  ' + name(b)), el('b', '', o ? 'Off until ' + clock(o.to) : 'On now'), el('small', '', 'Today: ' + hours(mains.table(b, day))))
    row.classList.toggle('open', !o)
    return row
  }
  function page() {
    const b = h.blockAt(car.x, car.z), held = h.controls.loadShed, coming = mains.coming, status = el('div', 'rw-status'), out = [status]
    status.append(h.chip('Stage', String(mains.stage)), h.chip('You are in', name(b)), h.chip('Here', h.blackout ? 'off' : 'on'))
    if (coming) status.append(h.chip('From ' + clock(coming.at), 'stage ' + coming.stage))
    if (held !== 'auto') out.push(el('p', '', held === 'off' ? 'Load-shedding is switched off in the menu, under Settings.' : 'Stage ' + held + ' is held in the menu, under Settings. Jobs in the dark pay nothing extra for it.'))
    out.push(...(h.features.get('climate')?.page() ?? []))
    out.push(el('h3', 'rw-sec', 'Load-shedding today'), lineFor(suburb(car.x, car.z), b))
    const box = el('div', 'rw-find'), input = el('input'), found = el('div')
    input.type = 'search'
    input.value = query
    input.placeholder = 'Look up a suburb or town'
    input.setAttribute('aria-label', 'Look up when a suburb is off')
    const show = () => {
      query = input.value
      const q = query.trim().toLowerCase()
      const list = q ? h.manifest.places.filter((p) => p[0]?.toLowerCase().includes(q)).sort((x, y) => x[0].toLowerCase().indexOf(q) - y[0].toLowerCase().indexOf(q)).slice(0, 4) : []
      place = list[0] ? { block: h.blockAt(list[0][2], -list[0][3]) } : null
      found.replaceChildren(...list.map((p) => lineFor(p[0], h.blockAt(p[2], -p[3]))), ...(q && !list.length ? [el('p', 'rw-none', 'No place on the map is called that.')] : []))
      const fresh = sheet()
      table.replaceWith(fresh)
      table = fresh
    }
    let table = sheet()
    input.oninput = show
    box.append(input, found)
    out.push(box, table, el('p', '', 'The table holds until the stage changes, at 05:00 or 16:00. A stolen cable keeps to no table.'))
    if (query) queueMicrotask(show)
    return out
  }
  function map(g, { X, Y, width, height }) {
    if (!mains.stage) return
    const at = now(), dark = [], soon = []
    for (let b = 0; b < BLOCKS; b++) { const n = mains.off(b) ? null : mains.next(b, at, 2); dark.push(mains.off(b)); soon.push(!!n) }
    for (const [, , x, y] of h.manifest.places) {
      const b = h.blockAt(x, -y)
      if (!dark[b] && !soon[b]) continue
      g.beginPath(); g.arc(X(x), Y(y), dark[b] ? 3.6 : 2.6, 0, 7)
      if (dark[b]) { g.fillStyle = '#05080e'; g.fill() }
      g.lineWidth = dark[b] ? 2 : 1
      g.strokeStyle = dark[b] ? DARK : '#7fb2ff80'
      g.stroke()
    }
    // Today's table, in the corner of the map that has no streets.
    const w = 13, tall = 13, left = 64, x0 = width - left - SLOTS * w - 18, y0 = height - 24 - BLOCKS * tall - 34, day = floor(at / 24), mine = h.blockAt(car.x, car.z)
    g.fillStyle = 'rgba(6,12,22,0.9)'
    g.fillRect(x0 - 8, y0 - 26, left + SLOTS * w + 18, BLOCKS * tall + 76)
    g.font = '700 12px Space, sans-serif'
    g.fillStyle = '#fff'
    g.fillText('Stage ' + mains.stage + ', off today', x0, y0 - 10)
    g.font = '600 10px Space, sans-serif'
    for (let b = 0; b < BLOCKS; b++) {
      const y = y0 + b * tall, rows = mains.table(b, day)
      g.fillStyle = b === mine ? '#2fe58c' : '#c3ccd6'
      g.fillText(name(b), x0, y + 10)
      for (let i = 0; i < SLOTS; i++) {
        g.fillStyle = rows.some(([s, e]) => s < (i + 1) * SLOT - 0.01 && e > i * SLOT + 0.01) ? DARK : 'rgba(255,255,255,0.09)'
        g.fillRect(x0 + left + i * w, y + 1, w - 2, tall - 3)
      }
    }
    g.fillStyle = '#98a3b0'
    for (const i of [0, 3, 6, 9]) g.fillText(String(i * SLOT).padStart(2, '0'), x0 + left + i * w, y0 + BLOCKS * tall + 11)
    g.fillStyle = '#fff'
    g.fillRect(x0 + left + ((at - day * 24) / SLOT) * w - 1, y0 - 2, 2, BLOCKS * tall + 2)
    const ky = y0 + BLOCKS * tall + 30
    g.lineWidth = 2
    for (const [i, colour, text] of [[0, DARK, 'off now'], [1, SOON, 'off within two hours']]) {
      g.strokeStyle = colour; g.beginPath(); g.arc(x0 + 5 + i * 72, ky - 4, 4, 0, 7); g.stroke()
      g.fillStyle = '#c3ccd6'; g.fillText(text, x0 + 14 + i * 72, ky)
    }
    // Substation repair / restoration countdown bars over dark substations.
    drawRepairBars(g, repairBarsData(mains, yardsNow(), at, h.blockAt), { X, Y })
  }

  return {
    take, offer,
    inverterCard: (button, tags) => card('inverter', button, tags),
    get generatorNear() { return generatorNear },
    frame(dt) {
      for (let i = stay.length - 1; i >= 0; i--) if (stay[i].actor.gone || stay[i].dist > 150) { if (!stay[i].actor.gone) stay[i].remove(); stay.splice(i, 1) }
      // Subtle generator hum cue near venues running backup generators during a blackout.
      if (h.blackout && (genCheck -= dt) <= 0) {
        genCheck = 1.5
        generatorNear = null
        let bestD = 55
        for (const p of h.nightOut?.within?.(car.x, car.z, 55) ?? []) {
          if (trading(p.kind, p.x, p.z, false) !== 'generator') continue
          const d = hypot(p.x - car.x, p.z - car.z)
          if (d < bestD) { bestD = d; generatorNear = { kind: p.kind, x: p.x, z: p.z, distance: d } }
        }
        if (generatorNear) h.cue('generator-hum', { distance: generatorNear.distance })
      } else if (!h.blackout) generatorNear = null
      if ((wait -= dt) > 0) return
      wait = 0.5
      const news = mains.tick(h.blockAt(car.x, car.z))
      if (news.length) { h.syncGrid(); if (!h.job?.dark) tell(news) }
    },
    // The cable thieves on the pavement (crimes.js): let them go and the block is dark, stop them and it is not.
    heard(name_, d) {
      if (name_ !== 'crime-over' || d?.id !== 'cable' || h.controls.loadShed !== 'auto') return
      const b = h.blockAt(d.x, d.z)
      if (d.good) return h.say('Cable saved: ' + name(b) + ' keeps its lights', 4)
      if (mains.off(b)) return
      mains.cut(b, SLOT)
      h.syncGrid()
    },
    ended() { if (!work) return; work.clear?.(); work = null },
    offers() {
      if (h.controls.loadShed !== 'auto' || busy()) return []
      const out = []
      for (const kind of ['inverter', 'diesel', 'guard']) {
        const at = offer[kind]()
        if (!at) continue
        const W = WORK[kind], km = (at.d * 1.3) / 1000
        const pay = kind === 'diesel' ? dieselPay(km) : kind === 'inverter' ? inverterPay(km) : W.pay
        out.push({
          from: 'Power Dispatch',
          title: W.name,
          pay,
          text: (at.name || suburb(at.x, at.z)) + ' is in the dark (' + metres(at.d) + '). ' + W.name + ' pays ' + money(pay) + '.',
          take: () => take(kind),
          sent() {},
        })
        break
      }
      return out
    },
    jobs({ tags, button, tab, entry }) {
      if (h.controls.loadShed === 'off') return null
      const stage = mains.stage ? '  ·  Stage ' + mains.stage : ''
      const workRows = [card('diesel', button, tags), card('guard', button, tags)]
      if (tab !== undefined || entry !== undefined) workRows.push(card('inverter', button, tags))
      return [
        { tab: 'work', first: h.blackout, title: 'While the lights are out' + stage, rows: workRows },
        { tab: 'crime', first: h.blackout, title: 'While nobody can see' + stage, rows: [card('strip', button, tags)] },
      ]
    },
    papers: () => [{ tab: 'Grid and weather', at: 30, body: page }],
    map,
    menu: ({ go }) => [{ group: 'go', rows: [go('Load-shedding and weather', '', () => h.features.get('papers').open('Grid and weather'))] }],
    save: () => mains.save(),
    dispose() { for (const r of stay) if (!r.actor.gone) r.remove(); stay.length = 0 },
  }
}
