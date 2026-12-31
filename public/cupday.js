// The cups as the player meets them: the list on the job board (key C), the page of one cup with its rounds and its
// table, the line on the panel before a round, and what comes after it. The rules and the save are cups.js; the races
// themselves are raceday.js's, which makes this and hands it what the two share.
//
//   row()                 the row on the job board      board()   the five cups      page(id)   one of them
//   ask(id)               what raceday.js open() needs for the next round, or null
//   strip(a, again)       what the panel before that round says of the cup; again() draws that panel once more
//   fix()                 the back-street fix of the menu, for before a race
//   set(a)                the round is about to start: the car has the damage it brought from the last one
//   result(r)             it is over; what cups.js says of it, with the prize paid
//   over(a, news)         the panel after a round, or after the last one
import { CUPS, SPECIAL_CUPS, ALL_CUPS, SEASONS, CLEAN, POINTS, createCups, cupOf, canEnterCup, prizeOf, quickestOf } from './cups.js'
import { difficulty, nth } from './racepay.js'
import { raceMode } from './racemodes.js'
import { enters, letterOf } from './raceclass.js'
import { dark } from './ministers.js'
import { raceTime, plural, listed } from './raceview.js'

const { round, max, min } = Math
const KEEP = 0.75 // of the damage is left when the Kasi Cup's mechanic has been at it
const upper = (s) => s[0].toUpperCase() + s.slice(1)
export const classesOf = (cup) => (Array.isArray(cup.vehicles) ? 'bakkies & SUVs only' : !cup.classes ? 'any car' : cup.classes.includes('S') ? 'class ' + cup.classes[0] + ' and up' : 'class ' + cup.classes.join(' and '))
export function pitStopCost(damage = 0, { discount = 0 } = {}) {
  const d = max(0, min(1, Number(damage) || 0))
  if (d < 0.03) return 0
  const base = max(350, round((350 + d * 2400) / 50) * 50)
  return max(250, round((base * (1 - max(0, min(0.5, discount)))) / 50) * 50)
}

export function createCupday({ h, view, listOf, open, seed, levelOf, starter, records }) {
  const { el, button, tags, panel, money, car } = h
  const cups = createCups(h.storage)
  // Cups whose car is the one on the road: what happens to it there happens to it. After a new start of the game it
  // gets its damage back first.
  const live = new Set()
  const carName = (i) => h.FLEET[i]?.name ?? 'car'
  const courseOf = (cup, index) => listOf(cup.town).find((c) => c.id === cup.rounds[index][0]) ?? null
  const mineOf = (id) => cups.table(id).find((r) => r.you)
  const standing = (id) => { const m = mineOf(id); return nth(m.place) + ' with ' + plural(m.points, 'point') }
  const busy = () => h.job || h.mission || h.travelling

  function carry(id) {
    const run = cups.run(id)
    if (!run || live.has(id)) return
    if (run.vehicle === h.build.vehicle) car.damage = max(car.damage, run.damage)
    live.add(id)
  }
  function save() {
    for (const id of live) if (cups.run(id)?.vehicle === h.build.vehicle) cups.hurt(id, car.damage)
  }

  const allowed = (cup) => canEnterCup(h.build, cup, enters)

  // ---- the list -----------------------------------------------------------------------------------
  function row() {
    const b = button('', () => board()), on = cups.running, done = ALL_CUPS.filter((c) => cups.trophies(c.id).some((t) => t && t.place <= 3)).length
    b.dataset.key = 'C'
    b.append(el('strong', '', 'C  Cups'), el('small', '', on.length ? on.map((id) => { const n = cups.next(id); return `${cupOf(id).name}: round ${n.index + 1} is next${n.index ? ', you are ' + standing(id) : ''}` }).join('. ') + '.' : 'Eight series of three or four races against the same field: points, a table, a prize and a trophy.'),
      tags([['pay', money(prizeOf(CUPS[0], 0, 1)) + ' to ' + money(prizeOf(CUPS.at(-1), SEASONS.length - 1, 1))], done ? ['medal', plural(done, 'cup') + ' on your shelf'] : on.length ? null : ['', 'The first one is free']]))
    return b
  }
  function board() {
    if (busy()) return h.jobBoard()
    const cardOf = (cup, i) => {
      const b = button('', () => page(cup.id), 'rc-cupcard'), text = el('span'), run = cups.run(cup.id), best = trophyOf(cup.id), n = cups.next(cup.id)
      b.dataset.key = String(i + 1)
      text.append(el('strong', '', i + 1 + '  ' + cup.name), el('small', '', cup.line), tags([
        ['pay', money(prizeOf(cup, run?.season ?? season(cup.id), 1))], ['', cup.fee ? 'Entry ' + money(cup.fee) : 'Free to enter'], [allowed(cup) ? '' : 'risk', upper(classesOf(cup))],
        run ? ['medal', `Round ${n.index + 1} of ${cup.rounds.length} next` + (n.index ? ', ' + standing(cup.id) : '')] : ['', plural(cup.rounds.length, 'round')],
      ]))
      b.append(view.trophy(best?.metal, best?.text), text)
      return b
    }
    const rows = CUPS.map((cup, i) => cardOf(cup, i))
    const specRows = SPECIAL_CUPS.map((cup, i) => cardOf(cup, CUPS.length + i))
    const foot = el('div', 'rc-foot')
    foot.append(button('Back', () => h.jobBoard()), button('Trophies', () => records('cups')), button('Close', h.closePanel, 'rw-main'))
    panel('Cups', [...rows, el('h3', 'rw-sec', 'Specialty series'), ...specRows, el('p', '', 'Ten points for a win, then seven, five, three, two and one. One more for the quickest driving from gate to gate, and one for coming home without a knock. The damage of one round is still there in the next. You can stop after any round and carry on another day.'), foot])
    h.board = 'cups'
  }
  // The highest season with a trophy: { metal, text } or null.
  function trophyOf(id) {
    const list = cups.trophies(id)
    for (let i = list.length - 1; i >= 0; i--) if (list[i] && list[i].place <= 3) return { metal: ['gold', 'silver', 'bronze'][list[i].place - 1], text: nth(list[i].place) + ' in season ' + (i + 1) }
    return null
  }
  // The season somebody would enter next: the highest one that is open.
  const season = (id) => { let s = 0; while (s + 1 < SEASONS.length && !cups.can(id, s + 1)) s++; return s }

  // ---- one cup ------------------------------------------------------------------------------------
  function rounds(cup, id) {
    const box = el('ol', 'rc-rounds'), run = cups.run(id), done = run?.rounds.length ?? 0, mine = run ? mineOf(id) : null
    cup.rounds.forEach(([, m], i) => {
      const c = courseOf(cup, i), li = el('li', i === done && run ? 'next' : i < done ? 'done' : ''), what = el('span'), per = mine?.per[i], mode = raceMode(m)
      what.append(el('strong', '', c?.name ?? 'Not on this map'), el('small', '', [c && (c.city ?? c.road + ' ' + c.direction + 'bound'), c && (c.metres / 1000).toFixed(1) + ' km', mode.id !== 'race' && mode.name].filter(Boolean).join('  ·  ')))
      li.append(el('i', '', String(i + 1)), ...(c ? [view.outline(c.gates)] : []), what, el('b', '', per ? (per.out ? 'Out' : nth(per.place) + '  ·  ' + per.points) : i === done && run ? 'Next' : ''))
      box.append(li)
    })
    return box
  }
  // One patch between two visits to a workshop (workshop.js), plus a full mid-cup Workshop Pit Stop Repair.
  const fixable = () => h.wallet.cash >= h.fixCost() && !h.features.get('workshop').why({ still: true })
  function fix() {
    if (h.features.get('workshop').patch({ still: true })) save()
  }
  const pitCost = () => pitStopCost(car.damage, { discount: cups.perk('bakkie-rally') ? 0.2 : 0 })
  const pitStopable = () => car.damage >= 0.03 && h.wallet.cash >= pitCost() && !busy()
  function pitStop() {
    const cost = pitCost()
    if (!(cost > 0) || !pitStopable()) return false
    if (!h.charge(cost, 'Workshop pit stop repair', 'repairs')) return false
    car.damage = 0
    h.wear?.repair?.(1)
    const ws = h.features.get('workshop')
    if (ws) {
      if (ws.put && ws.state) {
        ws.put({ ...ws.state, damage: 0, engine: 0, tank: 0, suspension: 0, wheels: [0, 0, 0, 0], doors: { left: 0, right: 0 }, windows: { left: false, right: false }, patched: false })
      } else if ('patched' in ws) {
        ws.patched = false
      }
      ws.save?.()
    }
    h.cue?.('repair')
    save()
    return true
  }
  // again: draws the page this line is on once more, after the fix.
  function carLine(cup, again) {
    const box = el('div', 'rc-carline'), letter = letterOf(h.build), ok = allowed(cup), hurt = round(car.damage * 100)
    box.append(el('p', ok ? '' : 'no', ok ? `You drive the ${carName(h.build.vehicle)}, class ${letter}${hurt ? ', ' + hurt + '% damaged' : ', without a scratch'}.` : `The ${carName(h.build.vehicle)} is class ${letter}. This cup takes ${classesOf(cup)}: fetch another car from the garage.`))
    if (hurt >= 3) {
      const cost = h.fixCost(), b = button(`Back-street fix  ${money(cost)}`, () => { fix(); again() }, 'rc-fix')
      b.dataset.key = 'F'
      b.disabled = !fixable()
      const pCost = pitCost(), pb = button(`Workshop pit stop (100% repair)  ${money(pCost)}`, () => { if (pitStop()) again() }, 'rc-fix rc-pitstop')
      pb.dataset.key = 'P'
      pb.disabled = !pitStopable()
      box.append(b, pb)
    }
    return box
  }
  let chosen = {} // the season looked at, by cup
  function page(id) {
    if (busy()) return h.jobBoard()
    const cup = cupOf(id), run = cups.run(id), two = el('div', 'rc-two'), left = el('div'), right = el('div'), foot = el('div', 'rc-foot'), s = run?.season ?? chosen[id] ?? season(id), d = difficulty(SEASONS[s].difficulty)
    if (run) carry(id)
    left.append(el('h3', 'rw-sec', 'The rounds'), rounds(cup, id), carLine(cup, () => page(id)))
    const start = button('', () => {}, 'rw-main'), missing = cup.rounds.some((_, i) => !courseOf(cup, i))
    start.dataset.key = 'R'
    if (run) {
      const n = cups.next(id)
      right.append(el('h3', 'rw-sec', 'The table'), view.cupTable(cups.table(id), cup.rounds.length, { fresh: n.index - 1 }), el('p', 'rc-note', gap(id)))
      start.textContent = allowed(cup) ? 'Round ' + (n.index + 1) : 'Wrong class'
      start.disabled = !allowed(cup)
      start.onclick = () => next(id)
      const out = button('Leave the cup', () => sure(id))
      foot.append(button('Back', board), out, start)
    } else {
      const chips = el('div', 'rc-seasons'), pays = el('div', 'rc-sums')
      SEASONS.forEach((x, i) => {
        const why = cups.can(id, i), t = cups.trophies(id)[i], b = button('', () => { chosen[id] = i; page(id) }, 'rc-pick rc-level' + (i === s ? ' on' : ''))
        b.dataset.key = String(i + 1)
        b.disabled = !!why
        b.setAttribute('aria-pressed', String(i === s))
        b.append(el('strong', '', 'Season ' + (i + 1)), el('small', '', why || (t ? nth(t.place) + ' with ' + plural(t.points, 'point') : difficulty(x.difficulty).name)))
        chips.append(b)
      })
      for (const p of [1, 2, 3]) { const r = el('div'), had = cups.trophies(id)[s]?.paid ?? 0, owed = prizeOf(cup, s, p); r.append(el('span', '', nth(p) + ' place'), el('b', '', money(max(0, owed - had)))); pays.append(r) }
      right.append(el('h3', 'rw-sec', 'Which season'), chips, el('h3', 'rw-sec', 'What it pays'), pays,
        el('p', 'rc-note', (cups.trophies(id)[s] ? 'A prize is paid once: a better place than last time pays the difference. ' : '') + 'Every round pays its purse as well, on ' + d.name + '.'),
        el('h3', 'rw-sec', 'For the winner, for good'), el('p', 'rc-note' + (cups.perk(cup.perk.id) ? ' have' : ''), cup.perk.text + (cups.perk(cup.perk.id) ? ' You have it.' : '')))
      const why = missing ? 'Not on this map' : !allowed(cup) ? 'Wrong class' : cup.fee > h.wallet.cash ? 'You need ' + money(cup.fee) : ''
      start.textContent = why || (cup.fee ? 'Enter for ' + money(cup.fee) : 'Enter')
      start.disabled = !!why
      start.onclick = () => enter(cup, s)
      foot.append(button('Back', board), start)
    }
    two.append(left, right)
    panel(cup.name + '  ·  Season ' + (s + 1), [el('p', 'rc-sub', cup.line + ' ' + upper(classesOf(cup)) + '.' + (cup.night ? ' Raced after dark: you wait at the start until eight.' : '')), two, foot])
    h.board = 'cup'
  }
  // How far it is to the place above, or from the place below.
  function gap(id) {
    const rows = cups.table(id), i = rows.findIndex((r) => r.you), up = rows[i - 1], down = rows[1], left = cupOf(id).rounds.length - cups.run(id).rounds.length
    const togo = left === 1 ? 'One round to go.' : plural(left, 'round') + ' to go.'
    if (!cups.run(id).rounds.length) return 'Nobody has a point yet. ' + togo
    if (up) return (up.points === rows[i].points ? 'Level on points with ' + up.name : plural(up.points - rows[i].points, 'point') + ' behind ' + up.name) + '. ' + togo
    return (down.points === rows[i].points ? 'You lead, level on points with ' + down.name : 'You lead ' + down.name + ' by ' + plural(rows[i].points - down.points, 'point')) + '. ' + togo
  }
  function sure(id) {
    const cup = cupOf(id)
    panel('Leave the ' + cup.name + '?', [el('p', '', 'Your points are gone, and the entry fee with them. You can enter again from the first round.'), button('Leave it', () => { cups.leave(id); live.delete(id); board() }), button('Stay in it', () => page(id), 'rw-main')])
    h.board = 'cup'
  }
  function enter(cup, s) {
    if (cup.fee && !h.charge(cup.fee, cup.name + ' entry', 'stakes')) return h.say('You need ' + money(cup.fee) + ' for that', 3)
    const run = cups.enter(cup.id, { season: s, seed: seed(cup.id + ':' + s + ':' + h.random()), level: levelOf(SEASONS[s].difficulty), vehicle: h.build.vehicle })
    if (!run) return h.pay(cup.fee, cup.name + ' entry back', 'races')
    live.add(cup.id)
    page(cup.id)
  }

  // ---- a round ------------------------------------------------------------------------------------
  function ask(id) {
    const cup = cupOf(id), run = cups.run(id), n = cups.next(id), course = n && courseOf(cup, n.index)
    if (!course || !allowed(cup)) return null
    return { id, cup, course, index: n.index, last: n.last, mode: n.mode, difficulty: SEASONS[run.season].difficulty, level: run.level, grid: cups.grid(id), title: `${cup.name}  ·  Round ${n.index + 1} of ${cup.rounds.length}` }
  }
  function next(id) {
    const a = ask(id)
    if (!a) return page(id)
    return open(a.course, { city: a.cup.town, ministers: !!a.cup.ministers, mode: a.mode, difficulty: a.difficulty, cup: a })
  }
  function strip(a, again) {
    const box = el('div', 'rc-pay'), { cup, id } = a.cup
    box.append(el('p', '', (a.cup.index ? 'You are ' + standing(id) + '. ' + gap(id) : 'The first of ' + plural(cup.rounds.length, 'round') + '.') + ' Points: ' + listed(POINTS.slice(0, a.cup.grid.length + 1).map(String), false) + ', one more for the quickest driving and one for a clean run.'), carLine(cup, again))
    return box
  }
  function set(a) {
    carry(a.cup.id)
    // The ministers only race at night.
    if (a.cup.cup.night && !dark(h.hour)) h.passTime(20 - h.hour)
  }
  function result(r) {
    const { job } = r, { id, grid, cup } = job.cup, at = new Map(grid.map((g, i) => [g.id, i])), order = r.order.map((x) => x.id)
    const times = order.map((x) => [x, x === 'me' ? r.splits : r.seen[at.get(x)]])
    const damage = (x) => job.wrecks?.state(job.racers[at.get(x)]).damage ?? 0
    // The mechanic of the Kasi Cup sees to the car before the next round, whatever it was that hurt it.
    const news = cups.result(id, {
      order, out: r.order.filter((x) => x.out !== null).map((x) => x.id), fast: quickestOf(times), clean: order.filter((x) => (x === 'me' ? r.harm : damage(x)) <= CLEAN), damage: car.damage, vehicle: h.build.vehicle,
    })
    if (!news) return null
    if (news.done) live.delete(id)
    else live.add(id)
    if (news.prize) h.pay(news.prize, cup.name + ' prize', 'races')
    if (news.trophy && news.better) h.noted(news.place === 1 ? 'cup-won' : 'cup-podium', { cup: id, season: news.season })
    return news
  }
  // What is said of it when there is no room for the panel: the police are about, or the car is a wreck.
  function brief(news) {
    if (news.done) return news.trophy ? h.cards.honour(news.cup.name, (news.place === 1 ? 'You won it' : nth(news.place) + ' place') + (news.prize ? '  ·  ' + money(news.prize) : ''), 'gold') : h.say(news.cup.name + ' is over: you came ' + nth(news.place), 5)
    h.say(`${news.cup.name}, round ${news.round}: ${plural(news.points.get('me').points, 'point')}. The table is on the job board, C`, 5, { level: 'story' })
  }
  function over(a, news) {
    const { cup } = news, two = el('div', 'rc-two'), left = el('div'), right = el('div'), foot = el('div', 'rc-foot'), me = news.points.get('me')
    left.append(el('h3', 'rw-sec', 'How they came home'), view.standings(a.order, news.points))
    const lines = [...(a.job.sums ?? [])]
    if (a.news?.medalPay) lines.push(['Medals here', a.news.medalPay])
    if (news.prize) lines.push([nth(news.place) + ' in the ' + cup.name, news.prize])
    if (lines.length) left.append(el('h3', 'rw-sec', 'What it paid'), view.sums(lines, a.paid + (a.news?.medalPay ?? 0) + news.prize))
    for (const [label, x] of a.job.rows ?? []) if (!/ medal$|best$/.test(label)) { const d = el('div', 'rc-more'); d.append(el('span', '', label), el('b', '', x)); left.append(d) }
    if (news.done) {
      const box = el('div', 'rc-prize'), text = el('div')
      box.append(view.trophy(news.trophy), text)
      text.append(el('strong', '', news.place === 1 ? 'The cup is yours' : news.trophy ? nth(news.place) + ' place' : nth(news.place) + ' of ' + news.table.length))
      const short = news.table[0].points - news.table[news.place - 1].points
      text.append(el('p', '', news.trophy ? (news.better ? 'It stands on your shelf now, in Records and in the Papers.' : 'You have one like it already.') + (news.place > 1 ? ' You were ' + (short ? plural(short, 'point') : 'only a round win') + ' short of the cup.' : '') : 'Only the first three take something home. The cup can be entered again.'))
      if (news.perk) text.append(el('p', 'have', cup.perk.text))
      if (news.opens) text.append(el('p', '', 'Season ' + (news.season + 2) + ' is open, on ' + difficulty(SEASONS[news.season + 1].difficulty).name + '.'))
      right.append(box)
    }
    right.append(el('h3', 'rw-sec', news.done ? 'The final table' : 'The table'), view.cupTable(news.table, news.rounds, { fresh: news.round - 1 }))
    if (!news.done && cup.ministers) right.append(el('p', 'rc-note', 'The reshuffle: ' + listed(news.table.filter((r) => !r.you).map((r) => r.name + ' is now ' + r.crew), false) + '.'))
    else if (!news.done) right.append(el('p', 'rc-note', gap(cup.id)))
    if (news.done) {
      const again = button('Close', h.closePanel, 'rw-main')
      foot.append(button('Back to the cups', board), again)
    } else {
      const n = cups.next(cup.id), go = button('Next: ' + (courseOf(cup, n.index)?.name ?? ''), () => next(cup.id), 'rw-main')
      go.dataset.key = 'R'
      foot.append(button('Later', a.close), go)
    }
    two.append(left, right)
    const got = me.out ? 'No points: you did not finish.' : plural(me.points, 'point') + ' for ' + nth(me.place) + ' place' + (me.fast ? ', the quickest driving' : '') + (me.clean ? (me.fast ? ' and' : ',') + ' a clean run' : '') + '.'
    panel(news.done ? (news.place === 1 ? 'You won the ' + cup.name : nth(news.place) + ' in the ' + cup.name) : `${me.out ? 'Out of round ' + news.round : 'Round ' + news.round + ' of ' + news.rounds}  ·  ${a.job.course.name}`, [el('p', 'rc-sub', got + (a.splits.length && !me.out ? ' Your time was ' + raceTime(a.job.time) + '.' : '')), two, foot])
    h.board = 'results'
  }

  // The next round of a cup that is waiting, by text: once after the game was started.
  let reminded = false
  function offers() {
    const id = cups.running.find((x) => cups.run(x).rounds.length && !live.has(x) && ask(x))
    if (reminded || !id) return []
    const a = ask(id)
    return [{ from: starter, title: a.cup.name + ': round ' + (a.index + 1), pay: 0, text: `Round ${a.index + 1} of the ${a.cup.name} is at ${a.course.name}. You are ${standing(id)}.`, sent() { reminded = true }, take() { next(id) } }]
  }
  // The perk of the Kasi Cup, after any race that was finished.
  function mend() {
    if (!cups.perk('mend') || car.damage < 0.02) return 0
    const off = car.damage * (1 - KEEP)
    car.damage -= off
    h.wear.repair(off)
    return off
  }
  return { cups, row, board, page, ask, next, strip, fix, fixable, pitStop, pitStopable, pitCost, set, result, brief, over, save, offers, mend }
}
