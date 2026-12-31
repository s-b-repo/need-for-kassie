// The Street Ladder in the world (ladder.js has the rules): who turns up for a race, what a race did to his place, the
// page with everybody on it (J, then L, and in Papers), the captains' stakes and what they leave him, and the calls
// on the phone. Glue for world.js (features.js).
import { createLadder, PERKS, PERK_HOOT, PERK_VERGE, PERK_NIGHT, PERK_CROWN, CREW_MEETS, carOf, crewLine, captains, LAST } from './ladder.js'
import { colourOf } from './rivals.js'
import { sprints } from './sprints.js'

const { max, ceil, floor } = Math
const CLOSE = 2 // seconds between the two over the line that make it a close race
const KNOCK = 2.5 // m/s; below that it was paint, not a knock
const TELL = 5.2 // seconds after the results before the place is announced: they have gone by then
const LOOK = 5 // seconds between two looks at the phone
const REMIND = 5 * 60
const FIRST = 'ladder-told'

export function createLadderLife(h) {
  const { el, button, money, say } = h
  const ladder = createLadder(h.storage, { day: () => h.day, played: () => h.played, random: h.random })
  const heard = new Set() // what somebody has said since the garage: nobody says it twice
  let setting = false, after = null, wait = LOOK, texted = null, reminded = false, held = ladder.held

  const now = (town) => ({ town, night: h.night, wet: h.wet, dark: !!h.blackout })
  const place = (n = ladder.rank) => n + ' of ' + LAST
  const count = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)
  const courseName = (id) => sprints.find((c) => c.id === id)?.name ?? 'the Western Bypass'
  async function course(id) {
    const town = sprints.find((c) => c.id === id)
    return town ? { route: town, city: true } : { route: (await h.freewayRoutes()).find((r) => r.id === id), city: false }
  }
  // One of them has something to say: a text, once.
  function text(p, kind, line = ladder.say(p.id, kind)) {
    if (!line || heard.has(line)) return
    heard.add(line)
    h.cases.text(p.first, line + (/[.!?]$/.test(line) ? '' : '.'))
  }

  // ---- racing -----------------------------------------------------------------------------------------
  // One to one on their own course: a captain for his stake, or somebody who called him out.
  async function against(p, kind, stake = 0) {
    if (setting || h.job || h.mission || h.travelling) return
    if (stake && h.wallet.cash < stake) return say('Each puts ' + money(stake) + ' on the bonnet, and you have ' + money(h.wallet.cash), 4)
    setting = true
    h.closePanel()
    const back = () => { if (ladder.held) { ladder.release(); h.pay(stake, 'Stake back  ·  ' + p.first, 'races') } }
    try {
      const c = await course(p.home)
      if (!c.route || (stake && !h.charge(stake, 'Stake  ·  ' + p.first, 'stakes'))) return say('Not now. Try again in a moment', 3)
      if (stake) ladder.hold(p.id, stake)
      const rival = ladder.rival(p.id, now(c.city))
      if (kind === 'captain') rival.quote = ladder.say(p.id, 'dare')
      await h.freewayRace(c.route, {
        city: c.city, field: [rival],
        more: { ladder: { kind, id: p.id, stake }, text: c.route.name + ', you and ' + p.first + '. ' + (stake ? money(stake) + ' each, winner takes both.' : 'The winner has the place.') },
      })
      if (h.job?.ladder?.id !== p.id) back()
    } catch (e) {
      back()
      throw e
    } finally { setting = false }
  }
  // #1 Title Defence Gauntlet one-to-one against an upgraded Captain rematch or monthly elite challenger.
  async function startDefence() {
    const ch = ladder.challenger(now(true))
    if (!ch || setting || h.job || h.mission || h.travelling) return
    if (ch.stake && h.wallet.cash < ch.stake) return say('Title defence puts ' + money(ch.stake) + ' on the bonnet, and you have ' + money(h.wallet.cash), 4)
    setting = true
    h.closePanel()
    const back = () => { if (ladder.held) { ladder.release(); h.pay(ch.stake, 'Stake back  ·  ' + ch.person.first, 'races') } }
    try {
      const c = await course(ch.home)
      if (!c.route || (ch.stake && !h.charge(ch.stake, 'Title defence  ·  ' + ch.person.first, 'stakes'))) return say('Not now. Try again in a moment', 3)
      if (ch.stake) ladder.hold(ch.id, ch.stake)
      const fresh = ladder.challenger(now(c.city))
      await h.freewayRace(c.route, {
        city: c.city, field: [fresh.rival],
        more: {
          ladder: { kind: 'defence', id: ch.id, stake: ch.stake, bonusPurse: ch.bonusPurse, name: ch.person.first },
          text: `Title Defence #${ch.defenceNo} on ${c.route.name} against ${ch.person.first} (${ch.isCaptainRematch ? 'Upgraded Captain Rematch' : 'Gauntlet Challenger'}). ${money(ch.stake)} each + ${money(ch.bonusPurse)} defence bonus.`,
        },
      })
      if (h.job?.ladder?.id !== ch.id) back()
    } catch (e) {
      back()
      throw e
    } finally { setting = false }
  }
  // Crew Relay / Turf Meet against a full ladder crew on their home course.
  async function startCrewMeet(crewId) {
    const meet = ladder.crewMeet(crewId, now(true))
    if (!meet || setting || h.job || h.mission || h.travelling) return
    if (meet.night && !night()) return say(meet.name + ' only runs after dark (19:00–05:00)', 4)
    if (meet.stake && h.wallet.cash < meet.stake) return say('Turf meet buy-in is ' + money(meet.stake), 4)
    setting = true
    h.closePanel()
    try {
      const c = await course(meet.home)
      if (!c.route || (meet.stake && !h.charge(meet.stake, meet.name, 'stakes'))) return say('Not now. Try again in a moment', 3)
      await h.freewayRace(c.route, {
        city: c.city, field: meet.field,
        more: {
          ladder: { kind: 'turf', id: meet.id, stake: meet.stake, purse: meet.purse, crew: meet.crew },
          text: `${meet.name}: beat ${meet.crew} on their home turf for ${money(meet.purse)} and crew respect (${meet.perk.text}).`,
        },
      })
    } finally { setting = false }
  }
  // A race with whoever turns up: on the course of the one right above, then on others.
  const suggestion = () => {
    const up = ladder.above ?? ladder.below, runs = h.deeds.count('ladder-race'), others = sprints.filter((c) => c.id !== up.home)
    return runs % 3 === 0 || !others.length ? up.home : others[(runs * 5 + h.day) % others.length].id
  }
  async function raceForPlaces(id) {
    if (setting || h.job || h.mission) return
    setting = true
    try { const c = await course(id); if (c.route) await h.freewayRace(c.route, { city: c.city }) } finally { setting = false }
  }

  // ---- after a race -----------------------------------------------------------------------------------
  function row(job, label, value) { (job.rows ??= []).push([label, value]) }
  function settle(job, won) {
    if (!won && !(job.time > 0)) {
      const one = job.ladder
      if (one?.stake) {
        ladder.release()
        h.pay(one.stake, 'Stake back  ·  ' + ladder.entry(one.id).person.first, 'races')
      }
      return
    }
    const len = job.line?.len ?? 0
    const early = job.placed != null && Array.isArray(job.stops) && job.step < job.stops.length
    const met = job.racers.filter((r) => r.rival.id).map((r) => {
      const wrecked = !!r.out && job.wrecks?.state(r).by === 'player'
      const gap = r.done ? job.time - r.time : r.out ? Infinity : (len - r.s) / max(10, r.car?.speed ?? r.v ?? 0)
      return {
        id: r.rival.id,
        beaten: won && (early ? job.placed === 1 || !!r.out : !r.done),
        wrecked,
        close: won && !early && gap < CLOSE,
        clean: !((r.knocked ?? 0) > KNOCK),
      }
    })
    if (!met.length) return
    const one = job.ladder
    if (!one) {
      // Giving up costs nothing but the race; whoever he put out of it remembers all the same.
      const res = ladder.raced({ met: won ? met : met.filter((m) => m.wrecked) })
      if (!won) return
      h.deeds.add('ladder-race')
      row(job, 'Street Ladder', res.passed.length ? 'Up to ' + res.to + ', from ' + res.from : res.to + '  ·  ' + (res.wall ? res.wall.first + ' wants it one to one' : ladder.above ? ladder.above.first + ' is next' : 'number one'))
      after = { at: h.now + TELL, res, met, best: job.racers.filter((r) => r.rival.id && r.done).sort((a, b) => a.time - b.time)[0]?.rival.id ?? null }
    } else if (one.kind === 'defence') {
      const m = met[0] ?? { beaten: won, wrecked: false, close: false, clean: true }
      const def = ladder.defend(one.id, m.beaten, m)
      if (one.stake) {
        ladder.release()
        row(job, 'Title stake', (m.beaten ? '+' : '−') + money(one.stake))
        if (m.beaten) h.pay(one.stake * 2 + def.bonusPurse, 'Title defence  ·  ' + one.name, 'races')
      }
      row(job, 'Title Defence', m.beaten ? `Defended (#${def.count}, streak ${def.streak})` : def.lostCrown ? 'Lost #1 crown' : 'Defence failed')
      if (m.beaten) h.showCallout?.(`#1 DEFENDED · ×${def.count}`, `+${money(one.stake + def.bonusPurse)} · Streak ${def.streak}`, 'gold', 4)
      else h.showCallout?.('TITLE DEFENCE LOST', def.lostCrown ? 'Dropped to #2' : 'Challenge failed', 'fire', 3.5)
    } else if (one.kind === 'turf') {
      const beatenAll = won && met.every((m) => m.beaten)
      const legsWon = met.filter((m) => m.beaten).length
      const tr = ladder.recordTurfMeet(one.id, beatenAll, { legsWon })
      if (tr) {
        if (beatenAll) h.pay(one.stake + tr.purse, one.crew + ' Turf Meet', 'races')
        row(job, one.crew + ' Respect', tr.respect + '/100' + (tr.newlyUnlocked ? ' · PERK UNLOCKED!' : ''))
        if (tr.newlyUnlocked) h.showCallout?.(`${one.crew.toUpperCase()} RESPECT MAXED`, tr.perk.text, 'gold', 4)
        else if (beatenAll) h.showCallout?.(`${one.crew.toUpperCase()} TURF WON`, `Respect ${tr.respect}/100 · +${money(tr.purse)}`, 'gold', 3)
      }
    } else {
      const m = met[0], p = ladder.entry(one.id).person, res = ladder.duel(one.id, m.beaten, { ...m, kind: one.kind })
      h.deeds.add('ladder-one-to-one')
      if (one.stake) {
        ladder.release()
        row(job, 'Stake', (m.beaten ? '+' : '−') + money(one.stake))
        const tollMult = m.beaten && night() && ladder.crewPerk('toll-respect') ? 1.1 : 1
        if (m.beaten) h.pay(floor((one.stake * 2 * tollMult) / 10) * 10, 'Stakes  ·  ' + p.first, 'races')
      }
      row(job, 'Street Ladder', res.to < res.from ? 'Up to ' + res.to : res.lostPlace ? 'Down to ' + res.to : res.to + '')
      after = { at: h.now + TELL, res, met, one, person: p, won: m.beaten }
    }
    h.deeds.low('ladder-rank', ladder.rank)
  }
  // The place, once the results have gone: big when something changed, and a word from one of them.
  function announce(a) {
    const { res, met, one, person } = a, up = res.to < res.from
    const wrecked = met.find((m) => m.wrecked), who = (id) => ladder.entry(id).person
    if (one && res.opened) {
      h.cue('ladder-captain', { id: person.id })
      h.deeds.tell('ladder-captain', { name: person.first })
      h.playToneFX('streak')
      h.showCallout(res.to === 1 ? 'Number one' : person.first + ' beaten', PERKS[person.perk], 'gold', 4)
      say(PERKS[person.perk] + '  ·  from ' + person.first, 6, { level: 'story' })
      apply()
    } else if (up) {
      h.cue('ladder-up', { rank: res.to })
      h.playToneFX('streak')
      h.showCallout('Up to ' + res.to, 'Street Ladder  ·  past ' + res.passed.map((p) => p.first).join(', '), 'gold', 3)
    } else if (res.lostPlace) h.showCallout('Down to ' + res.to, 'Street Ladder  ·  ' + person.first + ' has your place', 'fire', 3)
    if (!h.deeds.count(FIRST)) {
      h.deeds.add(FIRST)
      say('The Street Ladder: leave somebody who stands above you behind and the place is yours. J, then L', 7, { level: 'story' })
    }
    if (res.wall && !heard.has('wall ' + res.wall.id)) {
      heard.add('wall ' + res.wall.id)
      text(res.wall, 'dare')
      say(res.wall.first + ' has to be beaten one to one, for ' + money(res.wall.stake) + ' each: J, then L', 6, { level: 'story' })
    } else if (wrecked) text(who(wrecked.id), 'wreck')
    else if (one) text(person, a.won ? 'lose' : 'win')
    else if (up) text(res.passed.at(-1), 'lose')
    else if (a.best) text(who(a.best), 'win')
    for (const m of res.moods) {
      const e = ladder.entry(m.person.id)
      if (m.by > 0 && e.grudge >= 3 && e.grudge - m.by < 3) say(m.person.first + ' has it in for you now  ·  shuts every door', 5)
      else if (m.by < 0 && e.grudge <= -3 && e.grudge - m.by > -3) { say(m.person.first + ' is on your side now  ·  stay in that slipstream', 5); text(m.person, 'friend') }
    }
  }

  // ---- what the captains leave him ---------------------------------------------------------------------
  const night = () => h.hour >= 19 || h.hour < 5
  function apply() { h.car.sure = ladder.perk('verge') ? 1 - PERK_VERGE : 0 }
  function purse(job) {
    if (!(job.pay > 0)) return
    if (ladder.perk('night') && night()) { job.pay *= PERK_NIGHT; row(job, 'Night purse', '+15 %') }
    if (ladder.perk('crown')) { job.pay *= PERK_CROWN; row(job, 'Number one', '+10 %') }
    if (ladder.crewPerk('torque-respect') && job.id !== 'freeway') { job.pay *= 1.08; row(job, 'Kasi Torque respect', '+8 %') }
    if (ladder.crewPerk('static-respect') && job.id === 'freeway') { job.pay *= 1.1; row(job, 'Highveld Static respect', '+10 %') }
    if (ladder.crewPerk('reef-respect') && (h.car?.damage ?? 0) < 0.05) { job.pay *= 1.1; row(job, 'Reef Runners clean apex', '+10 %') }
    job.pay = floor(job.pay / 10) * 10
  }

  // ---- calls -----------------------------------------------------------------------------------------------
  const left = () => max(1, ceil((ladder.open.until - h.played) / 60))
  function turnDown() {
    const d = ladder.drop()
    if (texted) h.cases.close(texted)
    texted = null
    if (d?.lost) { h.showCallout('Down to ' + d.rank, 'Street Ladder  ·  ' + d.person.first + ' has your place', 'fire', 3); say('No race, no place: ' + d.person.first + ' has your ' + (d.rank - 1), 5, { level: 'story' }) }
  }
  function accept() {
    const o = ladder.open
    if (!o) return
    if (texted) h.cases.close(texted)
    texted = null
    against(o.person, o.kind, o.kind === 'grudge' ? o.stake : 0)
  }
  function call(o) {
    const p = o.person, where = 'once round ' + courseName(p.home)
    reminded = false
    texted = h.cases.text(p.first, o.kind === 'place'
      ? ladder.say(p.id, 'dare').replace(/[.?!]*$/, '') + '. My ' + (ladder.rank + 1) + ' against your ' + ladder.rank + ', ' + where + '. If I hear nothing in half an hour the place is mine.'
      : ladder.say(p.id, 'angry').replace(/[.?!]*$/, '') + '. ' + money(o.stake) + ' each, ' + where + '.',
    [{ id: 'now', text: 'Now. Warm it up' }, { id: 'later', text: 'Later. Keep the engine running' }, { id: 'no', text: o.kind === 'place' ? 'Take the place, I am busy' : 'Not today' }], (choice) => {
      texted = null
      if (choice === 'no') turnDown()
      else if (choice === 'now' && h.quiet()) accept()
      else say(p.first + ' waits ' + left() + ' minutes  ·  J, then L', 4)
    })
  }
  function phone() {
    const o = ladder.open
    if (o && ladder.late()) return turnDown()
    if (o) {
      if (!reminded && o.until - h.played < REMIND) { reminded = true; say(o.person.first + ' waits five more minutes for that race  ·  J, then L', 5, { level: 'story' }) }
      return
    }
    if (h.quiet() && !h.online?.active) { const c = ladder.call(); if (c) call(c) }
  }

  // ---- the page ----------------------------------------------------------------------------------------
  const dot = (colour) => { const i = el('i'); i.style.background = colour; return i }
  const mood = (e) => (e.beaten && !e.mood ? 'Beaten' : e.mood === 'angry' ? 'Wants you back' : e.mood === 'friend' ? 'Gives you a tow' : '')
  function rung(e) {
    const r = el('div', 'rw-rung' + (e.you ? ' you' : '') + (e.rank === ladder.rank - 1 ? ' next' : ''))
    if (e.you) {
      r.append(el('b', '', e.rank + ''), dot('var(--accent)'), el('strong', '', 'You'), el('span', '', h.FLEET[h.build.vehicle].name), el('small', '', ladder.best < e.rank ? 'Best so far: ' + ladder.best : 'Your best place so far'))
      return r
    }
    const p = e.person, met = e.won + e.lost
    r.append(el('b', '', e.rank + ''), dot(p.colour ?? colourOf({ crew: p.crew })), el('strong', '', p.first + ' “' + p.nick + '”'),
      el('span', '', p.captain && !e.beaten ? 'Captain  ·  ' + money(p.stake) : met ? e.won + '–' + e.lost + (mood(e) ? '  ·  ' + mood(e) : '') : ''),
      el('small', '', carOf(p) + '  ·  ' + crewLine(p) + ', ' + p.from + '  ·  ' + p.line))
    if (e.mood) r.classList.add(e.mood)
    return r
  }
  function status() {
    const box = el('div', 'rw-status'), up = ladder.above, perks = captains.filter((p) => ladder.perk(p.perk)).length
    box.append(h.chip('Your place', place()), h.chip(up ? 'Next' : 'Below you', (up ?? ladder.below).first), h.chip('Captains beaten', perks + ' of ' + captains.length), h.chip('In the wallet', money(h.wallet.cash)))
    return box
  }
  // near: his own part of it, which is what matters before a race. Everybody is in Papers.
  const list = (near = false) => { const box = el('div', 'rw-ladder'); box.append(...ladder.list().filter((e) => !near || (e.rank >= ladder.rank - 6 && e.rank <= ladder.rank + 3)).map(rung)); return box }
  function gifts() {
    const won = captains.filter((p) => ladder.perk(p.perk))
    return won.length ? [el('h3', 'rw-sec', 'What the captains gave you'), ...won.map((p) => { const r = el('div', 'rw-line open'); r.append(el('span', '', PERKS[p.perk]), el('small', '', p.first + ', ' + crewLine(p))); return r })] : []
  }
  const about = 'Leave somebody who stands above you behind in a race and the place is yours, three places a race at most. A captain gives way only one to one, for money.'

  function board() {
    const actions = [], wall = ladder.wall, open = ladder.open, id = suggestion()
    const add = (title, small, chips, fn, shut = false) => {
      const b = button('', fn, 'rw-strip'), key = actions.length + 1
      b.dataset.key = key
      b.disabled = shut
      b.append(el('strong', '', key + '  ' + title), el('small', '', small), h.tags(chips))
      actions.push(b)
    }
    if (open) add(open.person.first + (open.kind === 'place' ? ' wants your place' : ' wants you back'), courseName(open.person.home) + ', one to one. ' + (open.kind === 'place' ? 'No show, and the place is gone.' : 'Winner takes both stakes.'),
      [open.kind === 'grudge' && ['pay', money(open.stake) + ' each'], ['risk', count(left(), 'minute') + ' left']], accept)
    const up = ladder.above, streets = h.features.get('streetracers'), q = up && streets?.where(up.id)
    add(up ? 'Race for places' : 'Race as number one', courseName(id) + ', with ' + (up ?? ladder.below).first + ' and whoever else turns up. Every race on the board counts, not only this one.',
      [['', 'Up to three places'], ['', count(h.deeds.count('ladder-race'), 'race') + ' so far']], () => raceForPlaces(id))
    const next = wall ?? captains.find((p) => !ladder.perk(p.perk))
    if (next) {
      const early = next.after && !(h.hour >= next.after || h.hour < 5), poor = h.wallet.cash < next.stake
      const why = !wall ? 'From place ' + (ladder.rankOf(next.id) + 1) + ', right below' : early ? 'From ' + next.after + ':00' : poor ? 'You are ' + money(next.stake - h.wallet.cash) + ' short' : ''
      add(next.first + ', one to one', crewLine(next) + '. ' + courseName(next.home) + ', winner takes both stakes. Beaten: ' + PERKS[next.perk].charAt(0).toLowerCase() + PERKS[next.perk].slice(1) + '.',
        [['pay', money(next.stake) + ' each'], why && ['risk', why]], () => against(next, 'captain', next.stake), !!why)
    }
    if (q) add('Find ' + up.first + ' on the road', 'Cruises near ' + (h.suburbAt(q.x, q.z)?.[0] ?? up.from) + '. The sat-nav takes you there: hoot (2) next to the car for a race to a gate.',
      [['', Math.round(Math.hypot(q.x - h.car.x, q.z - h.car.z) / 1000) + ' km from here']], () => { h.closePanel(); streets.find(up.id) })
    // #1 Title Defence Gauntlet card once sitting at Rank #1
    if (ladder.rank === 1) {
      const ch = ladder.challenger(now(true))
      if (ch) {
        const poor = h.wallet.cash < ch.stake
        add('Defend #1 vs ' + ch.person.first, (ch.isCaptainRematch ? 'Upgraded Captain Rematch' : 'Monthly Gauntlet Challenger') + ' · ' + courseName(ch.home) + '. ' + money(ch.stake) + ' each + ' + money(ch.bonusPurse) + ' bonus.',
          [['pay', '+' + money(ch.stake + ch.bonusPurse)], ['', 'Defences: ' + ladder.defences.count], poor && ['risk', 'Short ' + money(ch.stake - h.wallet.cash)]], startDefence, poor)
      }
    }
    // Crew Relay / Turf Meet for the next unmaxed crew
    const nextTurf = ladder.turfStatus().find((t) => !t.perkUnlocked) ?? ladder.turfStatus()[0]
    if (nextTurf) {
      const closed = nextTurf.night && !night(), poor = h.wallet.cash < nextTurf.stake
      add(nextTurf.name + ' (' + nextTurf.crew + ')', 'Turf Meet against ' + nextTurf.crew + ' on ' + courseName(nextTurf.home) + '. Perk: ' + nextTurf.perk.text + '.',
        [['pay', money(nextTurf.purse)], ['', 'Respect ' + nextTurf.respect + '/100'], closed ? ['risk', 'After 19:00'] : poor ? ['risk', 'Need ' + money(nextTurf.stake)] : null],
        () => startCrewMeet(nextTurf.id), closed || poor)
    }
    h.panel('Street Ladder', [el('p', '', about + (ladder.highSlipReady ? ' High-Stakes Pink Slips (>R250k) are UNLOCKED with your 3-win streak!' : '')), status(), ...actions, el('h3', 'rw-sec', 'Your part of the ladder'), list(true), ...gifts(), button('Everybody', () => h.features.get('papers').open('Ladder')), button('All jobs', () => h.jobBoard()), button('Back', h.closePanel, 'rw-main'), el('p', '', 'The racers and their crews are invented.')])
    h.board = 'ladder'
  }

  apply()
  return {
    ladder,
    // For world.js raceField(): who turns up. For its hooter: how far it reaches.
    field: (n, how) => ladder.field(n, { ...now(how.town), ...how }),
    get reach() { return ladder.perk('hoot') ? PERK_HOOT : 1 },
    open: board, accept, startDefence, startCrewMeet,
    // A duel in the street is over (streetracers.js, which has the money): what it did to the places and the grudges.
    street(id, won, more) {
      const res = ladder.duel(id, won, more)
      after = { at: h.now + 3.4, res, met: [{ id, beaten: won, ...more }], one: { id }, person: ladder.entry(id).person, won }
      h.deeds.low('ladder-rank', ladder.rank)
      return res
    },

    began() { after = null },
    ending({ job, won }) {
      if (won && (job.racers || job.race || job.kind === 'dash')) purse(job)
      if (job.racers?.length) settle(job, won)
    },
    frame(dt) {
      // The game went away in the middle of a race for money: nobody won it.
      if (held) { h.pay(held.stake, 'Stake back  ·  ' + ladder.entry(held.id).person.first, 'races'); ladder.release(); held = null }
      if (after && h.now > after.at && !h.job) { const a = after; after = null; announce(a) }
      if ((wait -= dt) > 0) return
      wait = LOOK
      phone()
    },
    jobs({ button, tags }) {
      const b = button('', board, 'rw-strip rw-wide'), up = ladder.above, open = ladder.open
      b.dataset.key = 'L'
      b.append(el('strong', '', 'L  ' + (up ? place() + '   ·   ' + up.first + ' is next' : 'Number one of ' + LAST)), el('small', '', about),
        tags([open && ['risk', open.person.first + ' is waiting for a race'], ladder.wall && ['pay', money(ladder.wall.stake) + ' against ' + ladder.wall.first]]))
      return [{ tab: 'races', title: 'The Street Ladder', rows: [b], first: true }]
    },
    papers: () => [{
      tab: 'Ladder', at: 20,
      body() {
        const told = ladder.told.map((t) => { const r = el('div', 'rw-line'); r.append(el('span', '', t.text), el('b', '', t.day === h.day ? 'Today' : count(h.day - t.day, 'day') + ' ago')); return r })
        const turfRows = ladder.turfStatus().map((t) => {
          const r = el('div', 'rw-line' + (t.perkUnlocked ? ' open' : ''))
          r.append(el('span', '', `${t.crew} · ${t.name} (${t.respect}/100 respect)`), el('b', '', t.perkUnlocked ? 'Perk active' : t.relaysWon + ' won'), el('small', '', t.perk.text))
          return r
        })
        const defNote = ladder.rank === 1 || ladder.defences.count > 0
          ? [el('h3', 'rw-sec', '#1 Title Defence Gauntlet'), el('p', '', `Defences won: ${ladder.defences.count} · Current streak: ${ladder.defences.streak} (best ${ladder.defences.bestStreak}).`)]
          : []
        return [el('p', '', about + ' Race from the job board: J, then L.'), status(), list(), ...gifts(), ...defNote, el('h3', 'rw-sec', 'Crew Turf Meets'), ...turfRows, ...(told.length ? [el('h3', 'rw-sec', 'Lately'), ...told] : [])]
      },
    }],
    save: () => ladder.save(),
  }
}
