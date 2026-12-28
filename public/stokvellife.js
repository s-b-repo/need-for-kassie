// The stokvel in the game: a thread on the phone with the club's name, ten faces on the Kasi page, the envelope handed over
// in a back room, the treasurer who drives off with it, and the street party in December. The rules are in stokvel.js.
// It keeps quiet: a standing order pays by itself, and the phone only goes when somebody wants an answer.
//
//   const savings = h.features.get('stokvel')
//     savings.club               the rules            savings.section(redraw)   its part of the Kasi page (kasi.js)
//     savings.chase()            after the treasurer, when he is on the road
import { createStokvel, TIERS, MEMBERS, TRUST, OFFER, SULKS, SIZE, ROUND, BONUS, TREASURER } from './stokvel.js'
import { createRunaway, point, beyond, kerb, metres } from './jobkit.js'

const { hypot, sin, cos, ceil, floor, max, min, round } = Math
const GREEN = '#7fe38a', HAND = 100 // seconds until an envelope comes through the car window
const BASKET = [['kota', 2], ['cooldrink', 3]]
const SBU = ['Ten people trusted me with this. That has not happened before.', 'I am going to count it. I am going to count it slowly.', 'Somebody hold my keys. No. Not you.']
const GOGO = ['Eat first. Nobody drives with that much money on an empty stomach.', 'Your grandmother would be proud. She would also want some.', 'Next month you bring the scones.']
const minutes = (s) => { const n = max(1, ceil(s / 60)); return n + (n === 1 ? ' minute' : ' minutes') }

// A face from the numbers of its member: skin, what is on the head, and the colour of the shirt.
const HAIR = {
  cap: '<path d="M13 20a11 11 0 0 1 22 0z"/><path d="M33 17h9v3h-9z"/>', bun: '<circle cx="24" cy="7" r="5"/><path d="M13 21a11 12 0 0 1 22 0q-11-6-22 0z"/>',
  hat: '<path d="M15 17q0-9 9-9t9 9z"/><path d="M8 16h32v3H8z"/>', wrap: '<path d="M12 20q-1-13 12-14t12 14q-12-5-24 0z"/><circle cx="33" cy="8" r="4"/>',
  beard: '<path d="M13 19a11 11 0 0 1 22 0q-11-5-22 0z"/><path d="M13.5 25q2 13 10.5 13t10.5-13q-3 5-10.5 5t-10.5-5z"/>', short: '<path d="M13 19a11 10 0 0 1 22 0q-11-5-22 0z"/>',
  braids: '<path d="M12 34V19a12 12 0 0 1 24 0v15h-3V20q-9-5-18 0v14z"/>', fade: '<path d="M14.5 15q1-7 9.5-7t9.5 7q-9-3-19 0z"/>',
  glasses: '<path d="M13 19a11 10 0 0 1 22 0q-11-4-22 0z"/><g fill="none" stroke="#e8d9a0" stroke-width="1.3"><circle cx="19.5" cy="23.5" r="3.2"/><circle cx="28.5" cy="23.5" r="3.2"/><path d="M22.7 23.5h2.6"/></g>',
}
function face(m) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  e.setAttribute('viewBox', '0 0 48 48')
  e.setAttribute('aria-hidden', 'true')
  e.innerHTML = '<path d="M5 48q2-12 19-12t19 12z" fill="' + m.top + '"/><path d="M19.5 30h9v8q-4.5 3-9 0z" fill="' + m.skin + '"/><ellipse cx="24" cy="23" rx="10.5" ry="12" fill="' + m.skin + '"/><g fill="#1a120d"><circle cx="19.7" cy="23.5" r="1.3"/><circle cx="28.3" cy="23.5" r="1.3"/></g><path d="M19.5 29q4.5 3.5 9 0" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/><g fill="' + (m.hat ?? '#222') + '">' + HAIR[m.hair] + '</g>'
  return e
}

export function createStokvelLife(h) {
  if (h.mission) return null
  const { car, city, el, button, money, say, random } = h
  const club = createStokvel(h.storage, { played: () => h.played, random, date: () => h.calendar.date })
  const pick = (list) => list[floor(random() * list.length) % list.length]
  let name = club.club?.name ?? 'The stokvel' // of the club he is in, or was in last
  const purse = { get cash() { return h.wallet.cash }, take: (n) => h.charge(n, name, 'people'), give: (n) => h.pay(n, name, 'other') }
  const who = (i) => club.member(i), chairs = () => who(6).name
  let leaving = false, texts = [], asked = null, chaseAsked = null, hand = null, party = null, look = 0, still = 0
  const text = (from, body, replies, fn, keep) => { texts.push({ from, body, replies, fn, keep }) }
  // In the order they came, one at a time, and never into a chase or a race.
  function post() {
    const t = texts.shift()
    if (!t) return
    const id = h.cases.text(t.from, t.body, t.replies?.map((s, i) => ({ id: 'r' + i, text: s })) ?? null, t.fn ? (choice) => t.fn(+choice.slice(1)) : null)
    if (t.keep) t.keep(id)
  }
  const drop = (id) => { if (id) h.cases.close(id) }

  // ---- what happens in a round --------------------------------------------------------------------------------------------
  function wanted() {
    const a = club.ask, m = who(a.who)
    if (a.kind === 'swap') return m.first + ': ' + m.swap + ' You are number ' + (club.mine + 1) + ', I am number ' + (club.order.indexOf(a.who) + 1) + '. Swap with me?'
    return m.first + ': ' + m.swap.replace(/\.$/, '') + '. Can you help with ' + money(a.rand) + '? You have it back in two rounds, with a little on top.'
  }
  const words = () => (club.ask.kind === 'swap' ? ['Take my turn', 'Let us share both', 'Not this time'] : ['Here is ' + money(club.ask.rand), 'I can do half', 'Not this month'])
  function reply(i) {
    if (!club.ask) return ''
    const m = who(club.ask.who), kind = club.ask.kind, yes = [1, 0.5, 0][i] ?? 0, r = club.answer(yes, purse)
    if (!r.ok) { say('There is not ' + money(r.rand) + ' in your wallet', 4); return 'short' }
    drop(asked)
    asked = null
    if (yes) h.deeds.add('stokvel-help')
    say(!yes ? m.first + ' understands. ' + m.first + ' will also remember' : kind === 'lend' ? m.first + ' has ' + money(r.rand) + ' and says thank you twice' : yes === 1 ? 'Swapped. You are number ' + (club.mine + 1) + ' now' : 'Half of ' + m.first + '’s pot is yours, and half of yours is ' + m.first + '’s', 5, { level: 'story' })
    return 'done'
  }
  function heard(n) {
    if (n.type === 'remind') text(name, 'Round ' + (club.round + 1) + ' closes in ' + minutes(n.left) + ' and we have ' + (club.owes ? 'two rounds' : 'nothing') + ' from you. ' + money(n.rand) + '.', ['Pay ' + money(n.rand), 'I will see'], (i) => { if (i === 0) settle() })
    else if (n.type === 'behind') text(name, 'Your ' + money(n.rand) + ' did not come, so gogo put it in from her tin. Pay both next time. If it happens twice, your chair goes to somebody else.', ['Pay it now', 'Later'], (i) => { if (i === 0) settle() })
    else if (n.type === 'out') {
      h.features.get('keepers')?.regulars.sulk(SULKS.ids, SULKS.seconds)
      text(name, 'Two rounds. We have given your chair away. ' + (n.back ? 'You get back what you put in, less one round for the trouble: ' + money(n.back) + '. ' : n.debt ? 'You had the pot and did not pay the rest: ' + money(n.debt) + ' is still open, and we collect. ' : '') + 'Mama Blessing and Uncle Yusuf have heard about it.')
    } else if (n.type === 'pot' || n.type === 'split') {
      hand = { rand: n.rand, until: h.now + HAND, host: club.round ? pickHost() : TREASURER, split: n.type === 'split' ? n.who : n.split }
      text(name, (n.type === 'pot' && !n.split ? 'It is your turn! ' : 'Your half of this one. ') + money(n.rand) + ' in an envelope. Stop somewhere and come in, or we bring it to the car.')
    } else if (n.type === 'ask') text(name, wanted(), words(), reply, (id) => { asked = id })
    else if (n.type === 'gone') { text(name, 'MR MOTAUNG HAS GONE WITH THE POT. ' + money(n.rand) + ', it was ' + who(n.who).first + '’s turn. He has Thabo’s bakkie and he is near you!', ['I am after him', 'I am not the police'], (i) => { if (i === 0) chase() }, (id) => { chaseAsked = id }) }
    else if (n.type === 'lostpot') { drop(chaseAsked); text(name, 'Mr Motaung is over the border and the bakkie with him. Everybody puts in a little extra. Mrs Motaung has the key to the tin from today.') }
    else if (n.type === 'repaid') say(who(n.who).first + ' pays you back: ' + money(n.rand), 4, { level: 'story' })
    else if (n.type === 'loan') { if (n.ok) say(money(n.rand) + ' back to the club. You are square', 4); else text(name, 'Your loan was for today: ' + money(n.rand) + '. We take it next round. Gogo is not angry, she is disappointed.') }
    else if (n.type === 'debt') say(name + ' came to collect: ' + money(n.rand) + (n.left ? ', ' + money(n.left) + ' to go' : '. That was the last of it'), 5)
    else if (n.type === 'december') celebrate(n.cash)
    else if (n.type === 'cycle') {
      const again = n.was, bigger = n.next
      h.deeds.add('stokvel-cycle')
      if (n.bonus) h.cards.honour('A full circle', name + ' went round, and everybody was paid. ' + money(n.bonus) + ' on top')
      text(name, 'Ten rounds, ten envelopes, ' + (n.bonus ? 'and nobody was ever late: ' + money(n.bonus) + ' for you on top. ' : 'and most of them on time. ') + 'Again?', ['Again, ' + money(TIERS[again].rand), ...(bigger >= 0 ? ['Bigger: ' + TIERS[bigger].name + ', ' + money(TIERS[bigger].rand)] : []), 'A break first'], (i) => { if (i === 0) join(again); else if (i === 1 && bigger >= 0) join(bigger) })
    }
  }
  const pickHost = () => { const rest = club.order.filter((i, k) => i && k < club.round); return rest.at(-1) ?? TREASURER }
  function settle() {
    const r = club.pay(purse)
    say(r.ok ? money(r.rand) + ' in the tin' + (r.late ? '. Two rounds, and gogo has her money back' : '. On time, and they saw it') : 'You are short: ' + money(r.rand) + ' is what they want', 4)
    return r.ok
  }
  function join(t) {
    if (!club.join(t)) { say(club.debt ? 'First the ' + money(club.debt) + ' you still owe them' : 'They are not taking anybody just now', 4); return false }
    name = club.club.name
    drop(offered)
    h.deeds.add('stokvel')
    h.cards.honour(name, 'You are number ' + (club.mine + 1) + ' of ten. ' + money(club.club.rand) + ' every ' + ROUND / 60 + ' minutes of driving, by itself')
    return true
  }

  // ---- the envelope ---------------------------------------------------------------------------------------------------------------
  const give = () => { const n = club.fetch(); if (n) h.pay(n, name, 'other'); return n }
  function handOver() {
    if (!club.envelope) { hand = null; return }
    if (!hand) { const n = give(); say(name + ': ' + money(n) + ' for you', 5, { level: 'story' }); return }
    if (still > 1) {
      const m = who(hand.host), rand = money(club.envelope)
      hand = null
      h.deeds.add('stokvel-pot')
      const lines = [[null, 'A back room, a table, and everybody who has a chair. In the middle lies one envelope.', { shot: 'wide' }], [m.name, m.hands], ['Sbu', pick(SBU)], ...(m === who(6) ? [] : [[chairs(), pick(GOGO)]])]
      const shown = h.playScene({ id: 'stokvel-payout', set: 'tavern', title: { title: rand, sub: name }, cast: { [m.name]: 'bookkeeper', Sbu: 'sbu', ...(m === who(6) ? {} : { [chairs()]: 'heavy1' }) }, lines }, { wait: 300, done: give })
      if (!shown) give()
    } else if (h.now > hand.until) {
      const m = who(hand.host)
      hand = null
      h.deeds.add('stokvel-pot')
      say(m.first + ' puts ' + money(give()) + ' through the window. “' + m.hands + '”', 7, { level: 'story' })
    }
  }

  // ---- the treasurer ----------------------------------------------------------------------------------------------------------------
  let run = null
  function chase() {
    if (!club.heist) return false
    if (h.job || h.travelling || h.stays()) { say('Finish this first. He is still on the road: F10, Business, Kasi', 5); return false }
    const at = beyond(h, 160, 320, { out: -2.2, kinds: [3, 7], blocked: true })
    if (!at) { say('He is not on these streets. Try from a bigger road', 4); return false }
    drop(chaseAsked)
    chaseAsked = null
    const { pot } = club.heist, limit = 210
    run = createRunaway(h, { id: 'stokvel-treasurer', name: 'Mr Motaung', vehicle: 3, build: { paint: 5 }, x: at.x, z: at.z, h: at.h, health: 5, quick: 0.74, speed: 8, onRam: (left) => { if (left > 0) say(pick(['The tin slides across the seat', 'A twenty flies out of the window', '“I was only going to count it at home!”']), 2.5, { key: 'treasurer' }) } })
    h.begin({ id: 'stokvel-ram', name: 'The treasurer', title: name + '  ·  the treasurer', kind: 'run', from: 'street', pay: max(600, club.club?.rand ?? 600), limit, stops: null,
      contact: { name: chairs(), colour: GREEN, open: ['He is in Thabo’s bakkie with our tin. Do not break the bakkie too much, Thabo is standing next to me.'], half: ['Is he crying? He always cries.'], hurt: ['Mind the tin!'], won: ['Bring it here. There is a plate for you, and it is a big plate.'] },
      run(dt, job) {
        const c = run.car, left = limit - job.time
        h.beacon.visible = run.dist > 30
        h.beacon.position.set(c.x, (Number.isFinite(c.y) ? c.y : h.ground(c.x, c.z)) + 60, c.z)
        point(h, c.x, c.z)
        if (run.dist > 750) { h.end(false, 'He got away'); return null }
        if (left <= 0 && !run.down) { h.end(false, 'He is over the border'); return null }
        if (run.down && c.speed < 1.5 && run.dist < 16) { h.end(true); return null }
        return { text: run.down ? 'Fetch the tin' : 'Stop Mr Motaung', meta: run.down ? 'Pull up beside him' : metres(run.dist) + '  ·  ' + run.hits + (run.hits === 1 ? ' good hit' : ' good hits') + '  ·  ' + money(pot), left: run.down ? null : left, progress: 1 - run.health / run.of }
      } })
    return true
  }
  function over({ job, won }) {
    if (job.id !== 'stokvel-ram') return
    run?.remove()
    run = null
    const back = club.caught(won), inv = h.nightOut?.inv
    if (!won) return void text(name, 'He got away with it. Everybody puts in a little extra. Mrs Motaung has the key to the tin from today.')
    let plates = 0
    for (const [id, n] of BASKET) plates += inv?.add(id, n, h.build.vehicle) ?? 0
    h.deeds.add('stokvel-saved')
    h.cards.honour('The club cooks for you', money(back) + ' is back in the tin' + (plates ? ', and there is food on your seat' : ''))
    text(name, money(back) + ' back in the tin! The rest went on petrol and a hat. Mrs Motaung has the key from today. Come and eat.')
  }

  // ---- December -------------------------------------------------------------------------------------------------------------------------
  function celebrate(cash) {
    const at = beyond(h, 200, 600, { out: 3.4, kinds: [5, 7] }) ?? kerb(h, car.x, car.z, { out: 3.4, reach: 300, kinds: [4, 7] })
    if (!at) { basket(); return text(name, 'Last round of the year, so it was double: ' + money(cash) + ' and the groceries are yours. Rest, everybody!') }
    const key = 'stokvel-party' + floor(h.now), spots = []
    for (let i = 1; i < SIZE; i++) {
      const m = who(i), a = (i / (SIZE - 1)) * 6.283, x = at.x + sin(a) * 2.6 - cos(at.h) * 1.8, z = at.z - cos(a) * 2.6 - sin(at.h) * 1.8
      spots.push({ role: 'm' + i, x, z, h: a + Math.PI, act: i % 3 ? 5 : 2, figure: m.figure, top: parseInt(m.top.slice(1), 16), legs: 0x2a2f3c })
    }
    party = { x: at.x, z: at.z, road: at.road, until: h.now + ROUND, spot: { key, kind: 'cast', n: spots.length, x: at.x, z: at.z, h: at.h, cast: spots } }
    text(name, 'LAST ROUND OF THE YEAR, SO IT IS DOUBLE! ' + money(cash) + ' for everybody and as much again in groceries. We are dancing in ' + (at.road || 'the next street') + '. Come and fetch yours, it is on your map.')
  }
  function basket() { for (const [id, n] of BASKET) h.nightOut?.inv?.add(id, n, h.build.vehicle) }
  function dance() {
    const there = hypot(party.x - car.x, party.z - car.z) < 24 && car.speed < 1.5
    if (!there && h.now < party.until) return
    if (!party.done) {
      party.done = true
      basket()
      h.slowmo.gain(1)
      if (there) { h.cue('rep-up'); h.deeds.add('stokvel-party'); h.cards.honour('Last round of the year', 'Two kotas, three cooldrinks and a dance with gogo. She won') } else say('Lwazi put your groceries on the back seat', 4, { level: 'story' })
      party.until = max(party.until, h.now + 60)
    } else if (h.now >= party.until) party = null
  }

  // ---- the page ---------------------------------------------------------------------------------------------------------------------------------
  function section(redraw) {
    const out = [], status = el('div', 'rw-status'), act = (label, fn, cls) => button(label, () => { fn(); redraw() }, cls)
    const trust = h.chip('Trust', round(club.trust) + ' of 100')
    if (!club.in) {
      status.append(trust, h.chip('Full circles', String(club.cycles)), ...(club.debt ? [h.chip('You owe', money(club.debt))] : []))
      out.push(status, el('p', '', 'Ten people, the same amount from each, and every round one of them takes the whole pot home. A round is ' + ROUND / 60 + ' minutes of driving: with the game off, nothing is due. The order is drawn when you join.'))
      TIERS.forEach((t, i) => {
        const b = act('', () => join(i), 'ws-place'), open = club.open(i)
        b.disabled = !open
        b.append(el('strong', '', t.name), el('small', '', open || i <= club.best ? money(t.rand) + ' a round  ·  the pot is ' + money(t.pot) + '  ·  ten rounds on time: ' + money(t.pot * BONUS) + ' on top' : 'Finish ten rounds of ' + TIERS[i - 1].name + ' on time first'), el('b', '', money(t.pot)))
        out.push(b)
      })
      if (club.debt) out.push(el('p', 'rw-none', 'You had the pot and stopped paying. They collect whenever there is something in your wallet, and until then no club takes you.'))
      else if (club.wait) out.push(el('p', 'rw-none', 'They are talking about you at the rank. Ask again in ' + minutes(club.wait) + ' of driving.'))
      return out
    }
    const t = club.club, mine = club.mine
    name = t.name
    status.append(trust, h.chip('Round', club.round + 1 + ' of ' + SIZE), h.chip('Paid out in', minutes(club.left)), h.chip('Your ' + money(t.rand), club.owes ? 'one round behind' : club.paid ? 'paid' : club.auto ? 'goes by itself' : 'not yet'))
    out.push(status, el('p', '', t.name + ': ' + money(t.rand) + ' from everybody, ' + money(t.pot) + ' for one. ' + (club.got >= 1 || (!club.split && mine < club.round) ? 'You have had yours; now it is the turn of the others.' : club.got > 0 ? 'You have had half; the other half is still to come.' : mine === club.round ? 'This round is yours!' : 'Your turn is in about ' + minutes(club.left + (mine - club.round) * ROUND) + ' of driving.')))
    const ring = el('div', 'sv-faces')
    club.order.forEach((i, k) => {
      const m = who(i), done = k < club.round, now = k === club.round, d = el('div', 'sv-face' + (done ? ' done' : now ? ' now' : '') + (i ? '' : ' you'))
      const pic = el('span', 'sv-pic')
      pic.append(face(m), el('span', 'sv-n', done ? '✓' : String(k + 1)))
      d.append(pic, el('strong', '', m.first), el('small', '', (i ? m.job : 'behind the wheel') + (i && club.split === i ? '  ·  shares with you' : '')), el('span', 'sv-when', done ? 'has had it' : now ? 'this round' : ''))
      ring.append(d)
    })
    out.push(ring)
    if (club.ask) {
      const box = el('div', 'sv-ask')
      box.append(el('p', '', wanted()), ...words().map((w, i) => act(w, () => reply(i))))
      out.push(box)
    }
    const row = el('div', 'sv-row')
    if (club.heist) row.append(act('After the treasurer!', () => { if (chase()) h.closePanel() }, 'rw-main'))
    if (!club.paid || club.owes) row.append(act('Pay ' + money((club.owes + (club.paid ? 0 : 1)) * t.rand) + ' now', settle))
    const auto = act('Standing order: ' + (club.auto ? 'on' : 'off'), () => club.standing(!club.auto))
    auto.setAttribute('aria-pressed', String(club.auto))
    row.append(auto)
    if (mine > club.round && !club.split) {
      const jump = act('Ask for this turn', () => { if (club.jump()) say('They look at each other, and then at gogo. She nods. This round is yours', 5, { level: 'story' }) })
      jump.disabled = !club.canJump
      jump.append(el('small', '', club.canJump ? 'costs 10 trust, once a circle' : club.trust < TRUST.jump ? 'from ' + TRUST.jump + ' trust' : 'once a circle'))
      row.append(jump)
    }
    if (club.credit) { const n = club.credit, b = act('Borrow ' + money(n), () => { if (club.borrow(n, purse)) say(money(n) + ' from the tin. ' + money(club.loan.rand) + ' goes back in two rounds', 5) }); b.append(el('small', '', '10% on top, back in two rounds')); row.append(b) }
    // Two presses: the first says what it costs.
    const had = club.got >= 1 ? 'You have had the pot, so the rounds that are left are still owed' : club.got > 0 ? 'You have had half the pot, so what you have not paid towards it is still owed' : 'You get back what you put in, less one round'
    if (!club.heist) row.append(act(leaving ? 'Yes, give up my chair' : 'Leave the club', () => {
      if (!leaving) { leaving = true; return }
      leaving = false
      const r = club.leave(purse)
      if (asked) { drop(asked); asked = null }
      if (r) say(r.debt ? 'You are out. ' + money(r.debt) + ' is still open, and gogo has a good memory' : 'You are out. ' + (r.back ? money(r.back) + ' comes back in an envelope' : 'There is nothing to come back'), 6)
    }), ...(leaving ? [act('Stay', () => { leaving = false })] : []))
    out.push(row)
    if (leaving) out.push(el('p', '', had + '. Gogo will ask why.'))
    const facts = [...club.lent.map((l) => who(l.who).first + ' owes you ' + money(l.rand)), club.loan && 'You owe the tin ' + money(club.loan.rand)].filter(Boolean)
    if (facts.length) out.push(el('p', '', facts.join('  ·  ')))
    out.push(el('p', 'rw-none', 'On time: 2 more trust. Late: 5 less. Twice in a row and you are out, and two keepers give you 5% less off for an hour. ' + TRUST.jump + ' trust and you may ask for your turn early.'))
    return out
  }

  // ---- the hooks ------------------------------------------------------------------------------------------------------------------------------------
  let offered = null
  function frame(dt) {
    if ((look += dt) < 0.5) return
    look = 0
    for (const n of club.frame(purse, { chasing: !!run })) { if (n.type === 'cycle' || n.type === 'turn' || n.type === 'pot') { if (asked && !club.ask) { drop(asked); asked = null } } heard(n) }
    if (party) dance()
    const calm = h.quiet() && !h.stays()
    still = calm && car.speed < 1 && h.$('panel').hidden ? still + 0.5 : 0
    if (!calm) return
    if (!club.offered && h.wallet.earned >= OFFER && h.played > 900 && h.now > 60) {
      club.offer()
      text('Gogo Dlamini', 'You are the one with the car. We are nine, and the tenth chair is empty. ' + money(TIERS[0].rand) + ' each, every round, and one of us takes the whole ' + money(TIERS[0].pot) + ' home. No bank, no forms, there are scones. Are you in?', ['I am in', 'Tell me more', 'Not for me'], (i) => { if (i === 0) join(0); else if (i === 1) h.features.get('kasi').open('stokvel') }, (id) => { offered = id })
    }
    if (texts.length) post()
    else if (club.envelope) handOver()
  }
  return {
    club, section, chase, join, frame,
    get party() { return party },
    ended: over,
    people: () => (party ? [party.spot] : []),
    marks: () => (party ? [{ x: party.x, z: party.z, colour: GREEN, r: 4, edge: true }] : []),
    save: () => club.save(),
    dispose() { run?.remove() },
  }
}
