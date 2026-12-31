// Driving for the KSS in the open city: the court that a big chase can end in, the work on the job board, the light on
// the dash, and what the captain gets to hear about his other work. The rules are in blueside.js and bluework.js, the ten
// jobs on the street in kssjobs.js. It is the story's own blueside: a deal taken there holds here, and the other way round.
import { blueside, BLUE, SUSPICION, WARN, STING, DOOR, TIPS, TIP_NETWORKS, KESTREL_LOANER, courtDoor } from './blueside.js'
import { DUTY, LIGHT, TEXTS, URGENT, REST, TIP_CHOICES, shelf, urgent, payFor, crooked, target, createLight, createPatrol, courtScenes, takenScene, refusedScene, promotionScene, offerText, minutes } from './bluework.js'
import { dossierPromptOptions, resolveDossierChoice } from './bluelights.js'
import { sceneFor, crossing, CAPTAIN_FROM } from './streetscenes.js'
import { paths as CREWS } from './crime.js'
import { acts } from './saga.js'
import { progress } from './legacy.js'
import { createKssJobs } from './kssjobs.js'
import { createKssProps } from './kssprops.js'

const { hypot, sin, cos, min, max, floor, ceil } = Math
const BLUE_COLOUR = '#5fb4ff'
const LIGHT_RANK = BLUE.ranks.findIndex((r) => r.issue?.includes('bluelight'))
// Seen at it: how close somebody in uniform has to be, and for how long, before there is a report.
const SEEN = { chase: 45, patrol: 35, chasing: 4, passing: 1.5 }
// Words on the captain's doubts, by how many there are.
const doubts = (n) => (n >= WARN ? 'The captain is watching you' : n >= 30 ? 'The captain wonders' : n > 0 ? 'A question or two' : 'The captain trusts you')

export function createKssLife(h) {
  if (h.mission) return null
  const side = blueside, { car, chase, docket, money, tools, escort, crime, nets, el } = h
  const light = createLight(), patrol = createPatrol({ random: h.random }), props = createKssProps(h)
  let perks = side.perks(), held = false, lit = false, loaned = false
  // A boss who was caught is with his lawyer for a while, and The Ledger counts before it moves another bag.
  const away = (network) => side.resting('boss:' + network, h.played) > 0
  const restOf = (id) => (id === 'kss-boss' ? min(...nets.list.map((n) => side.resting('boss:' + n.id, h.played))) : REST[id] ? side.resting(id, h.played) : 0)
  // The job she needs somebody for now, and what it pays on top.
  const needed = () => urgent(side, restOf), extra = (id) => (id === needed() ? URGENT : 0)
  const street = createKssJobs(h, { side, props, light: { get on() { return lit }, hold(on) { held = on } }, heard: (kind) => heardOf(kind), extra, away })
  const chapters = progress(h.storage).won
  const captain = () => side.rank() >= CAPTAIN_FROM || chapters >= acts[1].from
  const mokoena = () => (captain() ? 'Captain' : 'Lieutenant') + ' Thandi Mokoena'
  const text = (body, replies, answer) => h.cases.text(mokoena(), body, replies, answer)
  const sceneOptions = (o) => ({ captain: captain(), ...o })
  // What the rank gives, where the world looks for it.
  function refresh() {
    perks = side.perks()
    docket.scale = perks.docket
    tools.blue = side.joined
    h.$('docket').classList.toggle('blue', side.joined)
    if (!side.joined) { light.stop(); h.nightOut?.inv?.remove('bluelight', 9) }
  }

  // ---- the light on the dash ----------------------------------------------------------------------------------
  const shine = { x: 0, y: 0, z: 0, h: 0, reach: LIGHT.reach }
  const chip = h.button('', () => { chip.blur(); toggle() }, 'cool')
  Object.assign(chip, { id: 'rw-bluelight', type: 'button', title: 'KSS dash light ([)', hidden: true })
  h.$('gadget').after(chip)
  const owned = () => side.joined && (h.nightOut?.inv?.count('bluelight') ?? 0) > 0
  function lamps(dt) {
    light.frame(dt)
    const on = held || light.on
    if (on) Object.assign(shine, { x: car.x, y: car.y, z: car.z, h: car.h })
    escort.clear = on ? shine : null
    escort.siren = on ? 'patrol' : ''
    if (on || lit) props.light(on, h.now)
    lit = on
  }
  function drawChip() {
    const has = held || owned()
    h.setHidden('bluelight', chip, !has)
    if (!has) return
    const state = held || light.on ? 'shining' : light.ready ? 'ready' : 'cool'
    h.setCls('bluelightCls', chip, state)
    h.setText('bluelightText', chip, held ? 'Blue light on' : light.on ? 'Blue light  ' + ceil(light.left) + ' s' : light.ready ? '[  Blue light' : 'Blue light in ' + ceil(light.wait) + ' s')
    chip.style.setProperty('--g-pct', floor((held ? 1 : light.charge) * 100) + '%')
  }
  function toggle() {
    if (!owned()) {
      if (side.joined) h.say('The KSS hands out a dash light at ' + BLUE.ranks[LIGHT_RANK].title, 3, { key: 'bluelight' })
      return side.joined
    }
    if (held) return true
    if (light.on) { light.stop(); return true }
    if (!light.use()) { h.say('The light is charging  ·  ' + ceil(light.wait) + ' s', 2, { key: 'bluelight' }); return true }
    h.playToneFX('hoot')
    if (side.once('light')) h.say('Blue light on. For ' + LIGHT.on + ' seconds everybody in front of you pulls over. Then it charges for ' + LIGHT.wait + ' seconds', 6, { level: 'story', key: 'bluelight' })
    if (!h.job?.police) offDuty()
    return true
  }
  // Nobody sent him: whoever holds the ground here takes it personally.
  function offDuty() {
    const id = target('any', nets.list, nets.turfAt?.(car.x, car.z)) ?? null
    if (!id) return
    h.netNews(nets.note('light', { network: id }))
    h.say('Nobody sent you. ' + h.NET[id].name + ' saw a blue light  ·  standing −3', 4, { key: 'offduty' })
  }
  // The rank's own light, and a new one when the old one has gone missing.
  function issue() {
    const inv = h.nightOut?.inv
    if (!inv || !side.joined || side.rank() < LIGHT_RANK || inv.count('bluelight')) return
    if (inv.add('bluelight', 1, h.build.vehicle) && side.once('issued')) h.say('A blue light for your dash, signed out in your name. [ switches it on', 7, { level: 'story' })
  }

  // ---- two lives ------------------------------------------------------------------------------------------------
  // The piece of work he is on that she would mind: 'crew', 'network' or null.
  let shady = null, driven = 0, near = 0, seen = false
  const hidden = () => h.now < tools.cloned || !!h.nightOut?.inv?.effects().some((e) => e.id === 'disguise')
  const weigh = (kind) => (hidden() ? ceil(SUSPICION[kind] / 2) : SUSPICION[kind])
  function hold(def, go) {
    const kind = side.joined ? crooked(def, crime.pathOf(def.id)) : null
    if (!kind) return false
    const by = weigh(kind), at = side.suspicion, last = at + by >= 100
    if (!last && !side.once('both')) return false
    const who = def.network ? h.NET[def.network]?.name : CREWS[crime.pathOf(def.id)]?.crew
    const yes = h.button('', () => { h.closePanel(); go() }), no = h.button('', () => h.jobBoard())
    yes.dataset.key = '1'
    no.dataset.key = '2'
    yes.append(el('strong', '', 'Take it anyway'), el('small', '', last ? 'It ends the deal: ' + STING.stars + ' stars and up to ' + money(STING.fine) + '.' : 'Suspicion +' + by + ', to ' + (at + by) + ' of 100. ' + SUSPICION.seen + ' more if a patrol sees you at it.'))
    no.append(el('strong', '', 'Leave it'), el('small', '', 'Back to the job board.'))
    h.panel('Two lives', [
      el('p', '', last ? 'You are at ' + at + ' of 100 with the captain. This one takes you over, and then she comes for you herself.'
        : 'You drive for the KSS, and this is for ' + (who ?? 'the other side') + '. You may do both. The captain just must not hear about it too often.'),
      el('p', '', 'At ' + WARN + ' she says something. At 100 the deal is over. Work for her brings it down by ' + -SUSPICION.duty + ' a job, and time does the rest. A hoodie or cloned plates halve what she hears.'),
      yes, no,
    ])
    h.board = 'kss-ask'
    return true
  }
  function heardOf(kind) {
    const r = side.suspect(kind, { hidden: hidden(), played: h.played })
    if (r.event === 'sting') sting()
    else if (r.event === 'warning') h.playScene(sceneFor('blue-crime'), sceneOptions())
    return r
  }
  // A patrol in the traffic beside him, or whoever is chasing him close enough to read a number plate.
  function watched(dt) {
    if (!shady || seen || !h.job) return
    let close = false
    if (chase.heat > 0) { if (chase.seen) for (const u of chase.units) if (!u.firm && hypot(u.car.x - car.x, u.car.z - car.z) < SEEN.chase) { close = true; break } }
    else for (let i = 0; i < h.traffic.n && !close; i++) close = h.traffic.kind[i] === 5 && hypot(h.traffic.x[i] - car.x, h.traffic.z[i] - car.z) < SEEN.patrol
    near = close ? near + dt : chase.heat > 0 ? near : 0
    if (near < (chase.heat > 0 ? SEEN.chasing : SEEN.passing)) return
    seen = true
    const r = heardOf('seen')
    if (!r.event) h.say('That was a colleague, and they know your car  ·  KSS suspicion ' + r.suspicion + ' of 100', 5, { key: 'suspicion' })
  }
  // She has come for him herself.
  function sting() {
    refresh()
    h.raiseChase(STING.stars, STING.stars)
    const due = min(STING.fine, floor(h.wallet.cash / 2)), paid = due > 0 ? h.fine(due, 'KSS  •  the deal is off') : 0
    h.sayNow('The deal is off! ' + STING.stars + ' stars' + (paid ? ', and ' + money(paid) + ' gone' : '') + '. Drive!', 6)
    text(TEXTS.sting)
  }
  function sellTip(network = 'ledger', { rush = false } = {}) {
    if (rush) {
      if (side.tipIn(h.played) > 0) return h.say('No raid worth selling yet', 3)
      h.closePanel()
      street.startWarning?.(network)
      return
    }
    const r = side.tip(h.played, { network })
    h.closePanel()
    if (!r.ok) return h.say(r.why, 3)
    h.pay(r.pay, 'A tip-off sold', 'crews')
    const netObj = r.target && nets.list.find((n) => n.id === r.target.id)
    if (netObj) netObj.standing = min(100, (netObj.standing ?? 0) + (r.standingGain ?? 8))
    if (r.event === 'sting') return sting()
    const who = r.target?.name ?? 'The network'
    h.say(who + ' warned  ·  +' + money(r.pay) + '  ·  standing +' + (r.standingGain ?? 8) + '  ·  KSS suspicion ' + r.suspicion + ' of 100', 6, { level: 'story' })
    if (r.event === 'warning') h.playScene(sceneFor('blue-crime'), sceneOptions())
  }
  function loanKestrel() {
    if (!side.loanerAvailable()) return h.say('Kestrel loaner unlocks at Rank 5 (' + BLUE.ranks[5].title + ')', 3)
    if (h.job || chase.heat > 0) return h.say('Finish what you are doing first', 3)
    if (loaned) {
      loaned = false
      h.lend?.(null)
      h.say('KSS Ghost Kestrel returned to Marshalltown yard', 4)
      return true
    }
    if (!h.lend) return false
    loaned = true
    h.lend({ ...(h.stock ?? {}), ...KESTREL_LOANER.build })
    h.closePanel()
    h.say('Signed out: ' + KESTREL_LOANER.name + '. Unmarked intercept tune ready', 5, { level: 'story' })
    return true
  }
  function stepPatrol(dt) {
    if (!side.joined || h.job || chase.heat > 0) {
      if (patrol.target) patrol.clear()
      return
    }
    const ev = patrol.step(dt, { active: lit, car, traffic: h.traffic, crimes: h.crimes, rate: side.rate() })
    if (!ev) return
    if (ev.event === 'flagged') {
      h.say('KSS Patrol  ·  ' + ev.target.title + ' ahead. Pull them over with your blue light', 5, { key: 'patrol' })
    } else if (ev.event === 'intercepted') {
      const done = side.patrolDone(ev.kind, { played: h.played })
      if (!done.ok) return
      h.pay(done.pay, 'KSS patrol  ·  ' + ev.title, 'duty')
      const pr = h.features?.get?.('precincts')
      const here = pr?.here ?? pr?.precincts?.at?.(car.x, car.z)
      if (here && pr?.precincts?.cool) pr.precincts.cool(here.id, done.heatCool)
      h.showCallout?.('KSS Intercept', ev.title + '  ·  +' + money(done.pay), 'blue', 3.2)
      h.say(ev.title + ' dealt with  ·  +' + money(done.pay) + '  ·  precinct heat −' + done.heatCool + '  ·  suspicion ' + done.suspicion + ' of 100', 5, { key: 'patrol' })
    } else if (ev.event === 'lost') {
      h.say('Patrol target lost', 2.5, { key: 'patrol' })
    }
  }

  // ---- work for the captain ------------------------------------------------------------------------------------
  // What is said when the card with the pay has gone: seconds, and what.
  const soon = [], PAY_CARD = 5.2
  const after = (t, fn) => soon.push({ t, fn })
  let taking = false
  const why = () => (chase.heat > 0 ? 'Not with stars on you. Lose them first, then the KSS has work' : h.netSquad ? 'Lose the people behind you first' : h.bust ? 'Not now' : '')
  // The first time a job is taken there is a briefing for it, at her desk.
  function take(id) {
    if (h.job || taking || restOf(id) > 0) return
    const no = why()
    h.closePanel()
    if (no) return h.say(no, 4, { key: 'kss-stars' })
    const brief = 'brief-' + id
    const go = async () => {
      taking = true
      try { if (!h.job && !why() && await street.start(id)) warn() } finally { taking = false }
    }
    if (side.knows(brief) || !h.playScene(brief, sceneOptions({ wait: 0, done: (shown) => { taking = false; if (shown) side.once(brief); go() } }))) return void go()
    taking = true
  }
  // Before every job that can still end the deal.
  function warn() {
    const p = side.summary().probation
    if (p) h.say(p.fails === 2 ? 'Two failed on probation already. This one has to work, or the deal is off' : 'You are on probation: ' + p.left + (p.left === 1 ? ' job' : ' jobs') + ' to go' + (p.fails ? ', and one failed so far' : '') + '. Three failures end the deal', 5, { key: 'probation' })
  }
  const toGo = (s, gone = 0) => (s.next ? (s.next.need > gone ? s.next.need - gone + (s.next.need - gone === 1 ? ' job' : ' jobs') + ' to ' + s.next.title : s.next.title) : 'The top')
  function onDuty({ job, won, why: reason }) {
    street.ended(won)
    if (!won) {
      const r = side.failed(job.id, h.played)
      if (r.ended) return offProbation()
      if (r.fails) h.say(r.fails + ' of 3 failed jobs on probation. ' + (r.fails === 2 ? 'One more and the deal is off' : 'The third one ends the deal'), 6, { level: 'alarm' })
      return
    }
    const r = side.done(job.id)
    side.settle(h.wallet)
    if (!r) return // the bag was one too many, and the deal went with it
    side.suspect('duty', { played: h.played })
    if (REST[job.id]) side.rest(job.id === 'kss-boss' ? 'boss:' + job.against : job.id, REST[job.id], h.played)
    h.hustleOnly('kss-job')
    refresh()
    if (r.promoted) {
      const more = ['Your pay is ×' + side.rate() + ' from now on', r.offers.length && 'New work under KSS on the job board', perks.scanner && side.once('radio') && 'The KSS radio is yours, and the menu has a switch for it under Services'].filter(Boolean)
      after(PAY_CARD, () => {
        h.cue('rep-up')
        h.cards.honour(r.title, 'KSS', 'blue', 4.5)
        h.say(more.join('.  '), 8, { level: 'story' })
      })
      h.playScene(promotionScene(r.rank, { rating: h.stage.rating, captain: chapters >= acts[1].from }), { wait: 11000 })
      if (!r.next) h.playScene(sceneFor('blue-top'), sceneOptions())
    }
    cross(job)
  }
  // A crew he also works for finds out who drove the raid.
  function cross(job) {
    const c = crossing(job.id)
    if (!c || !((crime.summary().find((x) => x.path === c.path)?.jobs ?? 0) > 0)) return
    const scene = sceneFor('blue-cross', { job: job.id, crime: crime.summary() })
    crime.cross(c.path, c.cost)
    h.say(CREWS[c.path].crew + ' know who drove that  ·  ' + c.cost + ' jobs less with them', 6, { level: 'alarm' })
    if (scene && !side.knows(scene)) h.playScene(scene, sceneOptions({ done: (shown) => { if (shown) side.once(scene) } }))
  }
  function offProbation() {
    refresh()
    const paid = h.fine(STING.fine, 'KSS  •  the deal is off')
    h.say('Three failed jobs on probation. The deal is off' + (paid ? '  ·  ' + money(paid) + ' fine' : ''), 7, { level: 'alarm' })
    h.playScene('blue-ended', sceneOptions())
  }

  // ---- the court door ---------------------------------------------------------------------------------------------
  // A big one does not end at the roadside. asked: she has made her offer and waits for an answer.
  let kase = null, letter = null
  function caught({ peak }) {
    const stars = ceil(peak), court = !kase && courtDoor({ peak: stars, docket: docket.level, joined: side.joined, ended: side.ended, chapters, busts: side.busts })
    if (!court) { side.busted(); return false }
    kase = { stars, title: docket.title, refused: side.refused, rating: h.stage.rating, captain: captain(), asked: false, t: 0 }
    h.say('KSS keeps you this time. The magistrate sits in the morning', 6, { level: 'alarm' })
    if (!h.playScene(courtScenes(kase), { wait: 1500, done: morning })) morning(false)
    return true
  }
  function morning(shown) {
    h.passTime((8 - h.hour + 24) % 24 || 24)
    kase.asked = true
    if (shown) deal()
    else write()
  }
  function deal() {
    const yes = h.button('', () => accept(true)), no = h.button('', () => refuse(true))
    yes.dataset.key = '1'
    no.dataset.key = '2'
    yes.append(el('strong', '', 'In'), el('small', '', 'The charges go away and the docket is closed. You drive for the KSS: ten jobs on the job board, six ranks, pay from ' + money(900) + ' to ' + money(36000) + ', a radio and a light for the dash. The networks will not like it.'))
    no.append(el('strong', '', 'Not tonight'), el('small', '', money(DOOR.refused) + ' before the magistrate, and the docket stays as it is. She may ask again.'))
    h.panel('The deal', [el('p', '', '“' + offerText(kase.refused, kase.captain) + '”'), yes, no])
    h.board = 'kss-deal'
  }
  // Where no scene could play, or he closed the paper without an answer: the same in a text.
  function write() {
    kase.t = 0
    letter = text(offerText(kase.refused, kase.captain), [{ id: 'in', text: 'In' }, { id: 'no', text: 'Not tonight' }], (id) => (id === 'in' ? accept() : refuse()))
  }
  function settled() {
    if (letter) h.cases.close(letter)
    kase = letter = null
    side.busted(true)
    h.closePanel()
  }
  // there: he said it in the building, so the magistrate still has a line. By text he is on the road again.
  function accept(there = false) {
    if (!kase) return
    const o = kase
    settled()
    side.join('court')
    side.hearing('deal')
    for (let was = docket.level + 1; docket.level < was; docket.drop()) was = docket.level
    refresh()
    h.cards.honour('You drive for the KSS', BLUE.ranks[side.rank()].title, 'blue', 4.5)
    if (there) h.playScene(takenScene(o), { wait: 400 })
  }
  function refuse(there = false) {
    if (!kase) return
    const o = kase
    settled()
    const refused = side.refuse()
    side.hearing('refused')
    const paid = h.fine(DOOR.refused, 'KSS  •  before the magistrate')
    h.say((paid ? money(paid) + ' before the magistrate' : 'Nothing to take, so they took your belt') + (there ? '. The car is outside' : ''), 6)
    if (there) h.playScene(refusedScene({ ...o, refused }), { wait: 400 })
  }

  // ---- the hooks ---------------------------------------------------------------------------------------------------
  let lookIn = 0, calm = 0, welcomed = false
  refresh()
  // Twice a second is soon enough for these.
  function look(dt) {
    watched(dt)
    drawChip()
    if (kase?.asked) {
      kase.t += dt
      if (!letter && h.$('panel').hidden) write()
      else if (letter && kase.t > 120) refuse()
    }
    if (side.joined && !soon.length) issue()
    calm = h.quiet() && !kase ? calm + dt : 0
    if (calm < 6 || welcomed) return
    // On the payroll, by the story or by the magistrate: her text, and her office the first time.
    if (side.joined) {
      welcomed = true
      if (side.once('joined')) text(TEXTS.joined)
      if (!side.knows('monday')) h.playScene(sceneFor('blue-first'), sceneOptions({ done: (shown) => { if (shown) side.once('monday') } }))
    } else if (side.back(h.played)?.open && side.once('back-' + side.ends)) { welcomed = true; text(TEXTS.back) }
  }
  function dossierChoice(o, sell) {
    if (!h.prompts?.ask) return false
    const opts = dossierPromptOptions({ amount: o.amount, title: o.title, tier: o.tier, joined: side.joined })
    let settled = false
    const finish = (choiceId) => {
      if (settled) return
      settled = true
      const res = resolveDossierChoice(choiceId, { amount: o.amount, title: o.title, tier: o.tier, joined: side.joined })
      if (!res.ok) return sell()
      if (res.cash > 0) h.pay(res.cash, res.label, res.source)
      if (res.repGain > 0) h.fame?.note?.('hot-job', { heat: res.tier === 'state' ? 6 : 4 })
      if (res.courtImmunity > 0) h.features?.get?.('court')?.court?.grantImmunity?.(res.courtImmunity)
      if (res.suspicion < 0 && side.joined) side.suspect('dossier', { played: h.played })
      if (res.precinctCool > 0) {
        const pr = h.features?.get?.('precincts')
        const here = pr?.here ?? pr?.precincts?.at?.(car.x, car.z)
        if (here) pr?.precincts?.cool?.(here.id, res.precinctCool)
      }
      return res.line
    }
    return h.prompts.ask({
      id: 'vip-dossier-3way',
      who: 'Stolen VIP Dossier',
      colour: '#ffcf3a',
      urgent: true,
      seconds: 22,
      text: (o.title || 'Sealed dossier') + '. Choose your buyer:',
      pass: () => finish('press'),
      options: opts.map((opt) => ({
        label: opt.label,
        note: opt.note,
        side: opt.side,
        can: () => opt.can,
        fn: () => finish(opt.id),
      })),
    })
  }

  return {
    side, sceneOptions, light, patrol, street, hold, caught, toggle, take, heardOf, sellTip, loanKestrel,
    dossier: dossierChoice,
    frame(dt) {
      lamps(dt)
      stepPatrol(dt)
      street.frame(dt)
      side.cool(dt)
      for (let i = soon.length - 1; i >= 0; i--) if ((soon[i].t -= dt) <= 0) soon.splice(i, 1)[0].fn()
      if (shady && h.job) driven += dt
      if ((lookIn += dt) < 0.5) return
      look(lookIn)
      lookIn = 0
    },
    key(e) { return e.code === 'BracketLeft' && toggle() },
    item(event) { if (event !== 'bluelight') return false; toggle(); return true },
    began(job) {
      h.hud.goal.classList.toggle('kss', !!job.police)
      shady = side.joined ? crooked(job, job.path) : null
      driven = near = 0
      seen = false
    },
    ended(o) {
      const kind = shady
      shady = null
      if (o.job.police && DUTY[o.job.id]) return onDuty(o)
      if (!kind || !side.joined || (!o.won && driven < 30)) return
      const r = heardOf(kind)
      if (!r.event && !o.won) h.say('KSS suspicion +' + r.added + '  ·  ' + r.suspicion + ' of 100', 4, { key: 'suspicion' })
    },
    tune(what, value, job) {
      if (!side.joined) return
      if (what === 'grace') return value * perks.chase
      if (what === 'scanner') return value || (perks.scanner && side.radio)
      if (what !== 'pay') return
      // What it means for either life, on the result card.
      if (job.police && DUTY[job.id]) {
        const s = side.summary(), up = s.next?.need === 1 && BLUE.ranks[s.rank + 1]
        job.rows ??= []
        if (job.more) job.rows.push(['The captain needed it', '+' + job.more * 100 + '%'])
        job.rows.push(['KSS', toGo(s, 1)])
        if (up?.bonus && !h.wallet.paid('blue:' + (s.rank + 1))) job.rows.push(['Bonus for the rank', '+' + money(up.bonus)])
      }
      else if (shady) (job.rows ??= []).push(['KSS suspicion', '+' + weigh(shady) + ', now ' + min(100, side.suspicion + weigh(shady))])
    },
    jobs: board,
    menu({ setting, go }) {
      const s = side.summary(), out = []
      if (s.joined || s.ended) out.push({ group: 'status', rows: [h.chip('KSS', s.joined ? s.title + '  ·  ' + toGo(s) : 'The deal is off')] }, { group: 'go', rows: [go('KSS: the blue side', 'J K', () => h.jobBoard(null, 'kss'))] })
      if (perks.scanner) out.push({ group: 'Services', rows: [setting('KSS radio', side.radio ? 'on' : 'off', () => side.listen(!side.radio))] })
      return out
    },
    marks: () => {
      const m = street.marks()
      if (patrol.target) m.push({ x: patrol.target.x, z: patrol.target.z, colour: BLUE_COLOUR, r: 5.5, edge: true, map: false })
      return m
    },
    papers: () => [{ tab: 'KSS', part: 'The KSS', at: 35, body: page }],
    save: () => side.keep(),
    dispose() {
      street.dispose()
      props.dispose()
      chip.remove()
      escort.clear = null
      escort.siren = ''
      docket.scale = 1
    },
  }

  // ---- the board and the page ----------------------------------------------------------------------------------------
  // Rank, pay, what is missing for the next, probation, and what she has heard.
  function card(s) {
    const box = el('div', 'kss-card'), bar = (share, cls = '') => { const b = el('div', ('kss-bar ' + cls).trim()); b.append(el('i')); b.firstChild.style.width = max(0, min(1, share)) * 100 + '%'; return b }
    const row = (name, value, ...more) => { const r = el('div', 'kss-row'); r.append(el('span', '', name), el('b', '', value), ...more); return r }
    const from = BLUE.ranks[s.rank].jobs, to = BLUE.ranks[s.rank + 1]?.jobs
    box.append(row(s.title, 'Pay ×' + s.rate), row(toGo(s), s.jobs + (s.jobs === 1 ? ' job done' : ' jobs done'), bar(to ? (s.jobs - from) / (to - from) : 1)))
    if (s.probation) {
      const lights = el('div', 'kss-lights')
      for (let i = 0; i < 3; i++) lights.append(el('div', i < s.probation.fails ? 'on' : ''))
      box.append(row('Probation  ·  ' + s.probation.left + (s.probation.left === 1 ? ' job left' : ' jobs left'), s.probation.fails ? s.probation.fails + ' of 3 failed' : 'Three failures end the deal', lights))
    }
    box.append(row(doubts(s.suspicion), s.suspicion + ' of 100', bar(s.suspicion / 100, s.suspicion >= WARN ? 'doubt bad' : 'doubt')))
    return box
  }
  function wayBack() {
    const b = side.back(h.played), go = h.button('', () => {
      if (!side.goBack(h.wallet, h.played)) return
      refresh()
      h.closePanel()
      h.cue('rep-up')
      h.cards.honour('Back on the payroll', side.title(), 'blue', 4.5)
      h.say('Your old chair, Maseko: ' + side.title() + ', the same work and the same pay' + (side.summary().probation ? '. The failed ones on probation are forgotten' : ''), 6, { level: 'story' })
    })
    go.dataset.key = '1'
    go.disabled = !b.open || h.wallet.cash < b.price
    go.append(el('strong', '', 'Ask for your chair back   ·   ' + money(b.price)), el('small', '', b.open ? 'Your rank and your jobs stay. It costs more every time.' : 'Nobody picks up the phone yet. Try again after ' + minutes(b.wait) + ' of driving.'))
    return [el('p', '', b.why === 'sting' ? 'The deal is off. She saw you at work for the other side.' : 'The deal is off. Three jobs on probation, three failures.'), go]
  }
  function board({ tab, tags, button }) {
    const s = side.summary(), at = { tab: 'kss', label: 'KSS', key: 'K', first: true, keys: s.joined ? 'Keys 1–' + side.offers().length + ' start a job, P sells a tip-off.' : 'Key 1 asks for your chair back.' }
    if (!s.joined && !s.ended) return null
    if (tab !== 'kss') {
      const b = button('', () => h.jobBoard(null, 'kss'))
      b.append(el('strong', '', 'KSS   ·   ' + (s.joined ? s.title : 'The deal is off')), el('small', '', s.joined ? 'Work for the captain: ' + side.offers().length + ' of ten jobs open, ' + toGo(s) + '. What she needs now pays ' + URGENT * 100 + '% more: ' + DUTY[needed()].name.toLowerCase() + '. Press K.' : 'There is a way back, at a price. Press K.'))
      return [{ ...at, title: 'The blue side', rows: [b] }]
    }
    if (!s.joined) return [{ ...at, title: 'The blue side', rows: wayBack() }]
    const first = needed(), turf = nets.turfAt?.(car.x, car.z)
    const rows = shelf(side, first).map(({ def, rank, open }, i) => {
      const b = button('', () => take(def.id)), c = crossing(def.id), mine = c && crime.summary().find((x) => x.path === c.path), left = restOf(def.id), did = side.did(def.id)
      if (open) b.dataset.key = String((i + 1) % 10)
      b.disabled = !open || left > 0
      b.append(el('strong', '', def.name))
      if (!open) { b.append(el('small', '', 'Locked. The KSS gives this to a ' + BLUE.ranks[rank].title + '.')); return b }
      if (left > 0) { b.append(el('small', '', (def.id === 'kss-boss' ? 'Every boss in town is with his lawyer. The first one is out after ' : 'The Ledger is counting. The next bag moves after ') + minutes(left) + ' of driving.')); return b }
      const pay = (km) => money(payFor(def, km, s.rate * (1 + extra(def.id)))), against = target(def.against, nets.list, turf, def.id === 'kss-boss' ? away : undefined)
      b.append(el('small', '', def.text.replace('{place}', 'town')), tags([
        ['pay', def.pay ? pay(0) : pay(1.2) + '–' + pay(3)], def.id === first && ['pay', 'Needed now  +' + URGENT * 100 + '%'], ['', def.kind === 'stop' ? 'Takedown' : 'Drive'],
        against && ['', 'Hurts ' + h.NET[against].name], did > 0 && ['', 'Done ' + did + '×'],
        def.hunt && ['risk', 'They come after you'], mine?.jobs > 0 && ['risk', CREWS[c.path].crew + ' −' + c.cost + ' jobs'], !side.knows('brief-' + def.id) && ['', 'New'],
      ]))
      return b
    })
    const wait = side.tipIn(h.played), over = s.suspicion + SUSPICION.tip >= 100
    const tipRows = []
    const rushBtn = button('', () => sellTip('ghost', { rush: true }))
    rushBtn.disabled = wait > 0 || !!why() || !!h.job
    rushBtn.append(
      el('strong', '', 'Rush-ahead warning   ·   +' + Math.round(TIPS.rushBonus * 100) + '% bonus'),
      el('small', '', wait > 0 ? 'No raid moving for another ' + minutes(wait) + ' of driving.' : 'Race ahead of Sergeant Nkosi to warn Ghost Plates in person (+12 standing, bigger payout).'),
      tags([['pay', money(Math.round((side.tipPay() * (1 + TIPS.rushBonus)) / 10) * 10)], ['risk', 'Suspicion +' + SUSPICION.tip]]),
    )
    tipRows.push(rushBtn)
    for (const c of TIP_CHOICES) {
      const tip = button('', () => sellTip(c.id))
      tip.disabled = wait > 0
      if (c.id === 'ledger') tip.dataset.key = 'P'
      tip.append(
        el('strong', '', 'Sell a tip-off: ' + c.name + '   ·   ' + money(side.tipPay())),
        el('small', '', wait > 0 ? 'No raid worth selling for another ' + minutes(wait) + ' of driving.' : c.desc),
        tags([['pay', c.name + ' +8'], ['risk', 'Suspicion +' + SUSPICION.tip], over && ['risk', 'It ends the deal']]),
      )
      tipRows.push(tip)
    }
    const headerRows = [card(s), ...(why() ? [el('p', '', why() + '.')] : [])]
    if (side.loanerAvailable()) {
      const kb = button('', loanKestrel)
      kb.append(el('strong', '', loaned ? 'Return KSS Kestrel loaner' : 'Sign out ' + KESTREL_LOANER.name), el('small', '', loaned ? 'Return the unmarked interceptor and switch back to your own car.' : 'Rank 5 Task Force Liaison perk: unmarked interceptor with pursuit tune.'))
      headerRows.push(kb)
    }
    return [
      { ...at, title: 'The blue side', rows: headerRows },
      { ...at, title: 'Work', rows },
      { ...at, title: 'The other side of the table', rows: tipRows },
    ]
  }
  function page() {
    const s = side.summary(), out = [], line = (name, value, says, open = true) => { const r = el('div', 'rw-line' + (open ? ' open' : '')); r.append(el('span', '', name), el('b', '', value), el('small', '', says)); return r }
    if (s.joined) {
      const p = side.perks(), b = h.button('', () => h.jobBoard(null, 'kss'))
      b.append(el('strong', '', 'The work'), el('small', '', side.offers().length + ' of ten jobs are open to you. On the job board, J and then K.'))
      const done = Object.values(DUTY).filter((d) => side.did(d.id))
      if (done.length) out.push(el('p', '', 'Done so far: ' + done.map((d) => d.name + ' ' + side.did(d.id)).join('  ·  ')))
      out.push(card(s), b, el('h3', 'rw-sec', 'What the rank gives you'),
        line('Docket', '×' + p.docket, 'The captain makes calls: an offence puts that much of its points on your docket.'),
        line('KSS radio', p.scanner ? (side.radio ? 'On' : 'Off') : 'From ' + BLUE.ranks[1].title, 'What they say to each other, in your car. Switch it in the menu, under Services.', p.scanner),
        line('Patrols', p.chase > 1 ? '×' + p.chase : 'From ' + BLUE.ranks[1].title, 'They know the car, and wait that much longer before they mind something small.', p.chase > 1),
        line('Dash light', s.rank >= LIGHT_RANK ? '[' : 'From ' + BLUE.ranks[LIGHT_RANK].title, LIGHT.on + ' seconds in which everybody in front of you pulls over and nearby speeders, stolen cars or crimes flag as On-Duty Patrol intercepts (' + s.patrols + ' completed).', s.rank >= LIGHT_RANK),
        line('Kestrel loaner', s.kestrelLoaner ? 'Available' : 'From ' + BLUE.ranks[5].title, 'Sign out an unmarked KSS Ghost interceptor from the KSS board.', s.kestrelLoaner))
    } else if (s.ended) out.push(...wayBack())
    else out.push(
      el('p', '', 'You do not work for the KSS. Somebody in Marshalltown keeps a chair free for a driver, though, and she finds hers in court.'),
      line('First', chapters ? 'Done' : 'Chapter 1', 'Win the first chapter of the story, so that the KSS has heard of you.', chapters > 0),
      line('Then', docket.title, 'Get caught with ' + DOOR.peak + ' stars or more, or with the docket at “Wanted” or worse. That goes to the magistrate and not on a ticket.', chapters > 0),
      s.refused ? line('So far', 'Not tonight', 'She has asked ' + (s.refused === 1 ? 'once' : s.refused + ' times') + '. She will ask again, but not at every bust.') : line('The offer', 'In, or not', 'Drive for the KSS, or pay ' + money(DOOR.refused) + '. Nobody has to decide before that.', false),
    )
    out.push(el('h3', 'rw-sec', 'The ranks'), ...BLUE.ranks.map((r, i) => line(r.title, i === 0 ? 'The first day' : r.jobs + ' jobs', ['Pay ×' + r.rate, r.bonus && 'bonus ' + money(r.bonus), (r.offers ?? []).map((id) => DUTY[id].name).join(', ')].filter(Boolean).join('  ·  '), s.joined && i <= s.rank)))
    return out
  }
}
