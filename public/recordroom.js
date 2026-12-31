// The pages of records: every course with its best run, medals, splits, wall and ghost, the strips, and the last races.
// The same pages stand behind the Records button of the garage (game.js) and on the Races page of the Papers (F10 in
// free roam, raceday.js), so this knows neither: it is handed the books and gives back one element that draws itself
// again when a tab or a course is picked.
//
//   const room = createRecordroom({ book, ghosts, view, money, carName, courses, freeways, strips, dash, race, raceLabel })
//     courses(), freeways()   the lists of sprints.js and of n1.json and n14.json (empty while they are read)
//     strips()                [{ id, name, kind, area, metres, par, best, stars }] of zones.js
//     dash()                  the Simmonds Dash, one car a row: [{ vehicle, time }]
//     race(course, town)      what the button under a course does, and raceLabel(course) what it says
//     cups                    cups.js createCups(), for the shelf
//   room.node(tab)            the element; tab: town, freeway, strips, cups or last
//   room.draw()               once more, after something in a book changed
import { MEDALS, medalPay, goals } from './racebook.js'
import { CUPS, SPECIAL_CUPS, SEASONS, METALS, prizeOf } from './cups.js'
import { DIFFICULTIES, difficulty, nth } from './racepay.js'
import { raceMode } from './racemodes.js'
import { raceTime, split, lead, plural } from './raceview.js'

const { min, abs } = Math
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// The spaces in a date do not break.
export const dateOf = (at) => { if (!(at > 0)) return ''; const d = new Date(at); return [d.getDate(), MONTHS[d.getMonth()], d.getFullYear()].join(String.fromCharCode(160)) }
const KIND = { drift: 'Drift', speed: 'Flat out' }
// What is raced without choosing how hard.
const OTHER = { lap: 'Against par', dash: '680 metres, flat out', ministers: 'Against the ministers', cup: 'In a cup', attack: 'Time attack' }

export function createRecordroom({ book, ghosts = null, cups = null, outrun = null, spin = null, view, money, carName, courses, freeways = () => [], strips = () => [], dash = () => [], race = null, raceLabel = () => 'Race here', doc = document }) {
  const root = doc.createElement('div')
  root.className = 'rr'
  let tab = 'town', sure = false // sure: the ghost's button was pressed once
  const picked = {}
  const el = (tag, cls = '', text = '') => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text !== '') n.textContent = text; return n }
  // A button that draws the pages again keeps the focus: it is found by what it is for.
  function button(key, cls, fn, parts) {
    const b = el('button', cls)
    b.type = 'button'
    b.dataset.rr = key
    b.append(...parts)
    b.onclick = () => { fn(); for (const x of root.querySelectorAll('button')) if (x.dataset.rr === key) x.focus({ preventScroll: true }) }
    return b
  }
  const heading = (text, line = '') => { const h = el('h4', 'rr-head', text); if (line) h.append(el('small', '', line)); return h }
  const none = (text) => el('p', 'rr-none', text)
  function chips(list) {
    const box = el('div', 'rr-chips')
    for (const [label, value] of list) { const d = el('div'); d.append(el('b', '', value), el('span', '', label)); box.append(d) }
    return box
  }
  const TABS = [
    ['town', 'City', () => page('town', courses())],
    ['freeway', 'Freeway', () => page('freeway', freeways())],
    ['strips', 'Strips', stripsPage],
    ...(cups ? [['cups', 'Cups', cupsPage]] : []),
    ...(outrun ? [['outrun', 'Outrun', outrunPage]] : []),
    ...(spin ? [['spin', 'Spin pitches', spinPage]] : []),
    ['last', 'Last races', lastPage],
  ]

  // ---- the courses --------------------------------------------------------------------------------
  function page(which, list) {
    if (!list.length) return [none(which === 'town' ? 'There are no courses on this map.' : 'The freeway routes come with the map pack. They are not here yet.')]
    // Opened on the course raced last, or the first.
    const known = list.map((c) => [c, book.course(c.id)]), last = known.filter(([, k]) => k?.last).sort((a, b) => b[1].last - a[1].last)[0]
    const on = known.find(([c]) => c.id === picked[which]) ?? last ?? known[0], two = el('div', 'rr-two'), side = el('div', 'rr-list')
    for (const [c, k] of known) {
      const b = button(c.id, 'rr-course' + (c === on[0] ? ' on' : ''), () => { picked[which] = c.id; sure = false; draw() }, [view.outline(c.gates)]), text = el('span')
      text.append(el('strong', '', c.name), el('small', '', k?.best ? raceTime(k.best.time) + (k.races ? '  ·  won ' + k.wins + ' of ' + k.races : '') : k ? 'No time yet' : 'Not raced yet'))
      b.setAttribute('aria-pressed', String(c === on[0]))
      b.append(text, view.medal(k?.medal ?? 0))
      side.append(b)
    }
    two.append(side, one(on[0], on[1], which === 'town'))
    return [goalsOf(list), two]
  }
  // How far one is with all of them.
  function goalsOf(list) {
    const box = el('div', 'rr-goals')
    for (const g of goals(book, list)) {
      const d = el('div', g.have === g.of ? 'full' : ''), bar = el('i')
      bar.style.setProperty('--done', String(g.have / g.of))
      d.append(el('span', '', g.name), el('b', '', g.have + ' of ' + g.of), bar)
      box.append(d)
    }
    return box
  }
  function one(c, k, town) {
    const box = el('div', 'rr-one'), best = k?.best ?? null, ghost = ghosts?.get(c.id) ?? null
    const head = el('div', 'rr-top-line'), what = el('div'), say = race && raceLabel(c, town)
    what.append(el('h3', '', c.name), el('p', 'rr-sub', [town ? c.city : c.road + ' ' + c.direction + 'bound', c.from + ' to ' + c.to, ((k?.metres || c.metres) / 1000).toFixed(1) + ' km', plural(k?.gates || c.gates.length - 1, 'gate')].join('  ·  ')))
    head.append(what)
    if (say) head.append(button('race', 'rr-do go', () => race(c, town), [say]))
    box.append(head)
    if (!k) {
      box.append(none('Nobody has seen you race here yet. The times for its four medals are read off the road when you come to the start.'))
      return box
    }
    if (k.times) box.append(view.medals(k.times, k.medal, k.metres))
    const cols = el('div', 'rr-cols'), left = el('div'), right = el('div')
    if (best) {
      const sum = best.sectors.reduce((n, s) => n + s, 0), clock = el('div', 'rc-clock')
      clock.append(el('strong', '', raceTime(best.time)), el('small', '', [view.how(best), dateOf(best.at)].filter(Boolean).join('  ·  ')))
      if (k.next) clock.append(el('small', '', `${MEDALS[k.next.medal].name} at ${raceTime(k.next.time)}, ${k.next.left.toFixed(1)} s away, pays ${money(medalPay(k.next.medal, k.metres))}`))
      if (best.sectors.length > 1 && best.time - sum > 0.05) clock.append(el('small', '', 'Your best stretches put together: ' + raceTime(sum)))
      left.append(heading('Your best'), clock)
      if (best.splits.length > 1) left.append(table(best))
    } else left.append(heading('Your best'), none('You have not come over the line here yet.'))
    if (k.top.length > 1) {
      const list = el('ol', 'rr-top')
      k.top.forEach((r, i) => { const li = el('li'), what = el('span', '', carName(r.vehicle)); what.append(el('small', '', dateOf(r.at))); li.append(el('b', '', raceTime(r.time)), what, el('em', '', i ? split(r.time - k.top[0].time) : '')); list.append(li) })
      left.append(heading('The quickest'), list)
    }
    if (k.ideal) right.append(heading('The wall here', k.rank ? 'You stand ' + nth(k.rank) : 'Eight from round here'), view.wallList(c.id, k.ideal, k.town, best?.time ?? null, 9))
    if (k.cars.length) {
      const list = el('div', 'rr-class')
      for (const r of k.cars) { const d = el('div'); d.append(el('i', '', r.klass), el('b', '', raceTime(r.time)), el('small', '', carName(r.vehicle))); list.append(d) }
      right.append(heading('Best in each class'), list)
    }
    const by = tallies(k)
    if (by.length) { const list = el('div', 'rr-by'); for (const [label, text] of by) { const d = el('div'); d.append(el('span', '', label), el('b', '', text)); list.append(d) } right.append(heading('How it went'), list) }
    cols.append(left, right)
    box.append(cols)
    if (ghost) box.append(ghostLine(c, ghost))
    return box
  }
  // The best run gate by gate: when it came past, and the quickest that stretch was ever driven.
  function table(best) {
    const box = el('div', 'rc-splits rr-splits'), head = el('div', 'head')
    head.append(el('span', '', ''), el('b', '', 'Time'), el('em', '', 'Best stretch'))
    box.append(head)
    best.splits.forEach((t, i) => {
      const row = el('div')
      row.append(el('span', '', i === best.splits.length - 1 ? 'Finish' : 'Gate ' + (i + 1)), el('b', '', raceTime(t)), el('em', '', best.sectors[i].toFixed(1) + ' s'))
      box.append(row)
    })
    return box
  }
  // Won on each difficulty, and in each of the other ways to race.
  function tallies(k) {
    const out = []
    for (const d of DIFFICULTIES) {
      const rows = k.by.filter((b) => b.difficulty === d.id && b.mode !== 'attack' && b.mode !== 'ministers'), runs = rows.reduce((n, b) => n + b.runs, 0)
      if (runs) out.push([d.name, 'won ' + rows.reduce((n, b) => n + b.wins, 0) + ' of ' + runs])
    }
    const modes = new Map()
    for (const b of k.by) if (b.mode !== 'race') { const m = modes.get(b.mode) ?? { runs: 0, wins: 0 }; m.runs += b.runs; m.wins += b.wins; modes.set(b.mode, m) }
    for (const [id, m] of modes) out.push([OTHER[id] ?? raceMode(id).name, id === 'attack' ? plural(m.runs, 'run') : 'won ' + m.wins + ' of ' + m.runs])
    if (k.out) out.push(['Not finished', plural(k.out, 'time')])
    return out
  }
  function ghostLine(c, ghost) {
    const box = el('div', 'rr-foot')
    box.append(el('p', '', 'A ghost of your best run is kept: ' + raceTime(ghost.time) + ' in the ' + carName(ghost.vehicle) + '. Meet it in a time attack.'))
    box.append(button('ghost', 'rr-do' + (sure ? ' sure' : ''), () => { if (sure) ghosts.drop(c.id); sure = !sure; draw() }, [sure ? 'Yes, delete it for good' : 'Delete the ghost']))
    return box
  }

  // ---- the strips ---------------------------------------------------------------------------------
  function stripsPage() {
    const out = [], runs = dash(), laps = book.laps, two = el('div', 'rr-cols')
    const left = el('div'), right = el('div')
    left.append(heading('Simmonds Dash', '680 metres, flat out'))
    if (runs.length) {
      const list = el('ol', 'rr-top')
      runs.forEach((r, i) => { const li = el('li'); li.append(el('b', '', r.time.toFixed(2) + ' s'), el('span', '', carName(r.vehicle)), el('em', '', i ? '+' + (r.time - runs[0].time).toFixed(2) + ' s' : 'Your quickest car')); list.append(li) })
      left.append(list)
    } else left.append(none('Not driven yet. It is on the job board, under Races.'))
    right.append(heading('Laps round the block', 'The street sprint'))
    if (laps.runs) {
      const b = laps.best
      right.append(chips([['laps', String(laps.runs)], ...['gold', 'silver', 'bronze'].map((m, i) => [m, String(laps.medals[i])])]))
      if (b) right.append(el('p', 'rr-line', `Best against its par: ${raceTime(b.time)} for ${(b.metres / 1000).toFixed(1)} km${b.where ? ' in ' + b.where : ''}, ${abs(b.par - b.time).toFixed(1)} s ${b.time <= b.par ? 'inside' : 'over'} par, in the ${carName(b.vehicle)}.`))
    } else right.append(none('Not driven yet. No two laps are the same: each is held against its own par.'))
    two.append(left, right)
    out.push(two)
    const list = strips()
    if (!list.length) return out
    const done = list.reduce((n, z) => n + z.stars, 0), grid = el('div', 'rr-strips')
    out.push(heading('Drift and flat-out strips', done + ' of ' + list.length * 3 + ' stars'), grid)
    for (const z of list) {
      const unit = z.kind === 'drift' ? ' points' : ' km/h', d = el('div', z.stars === 3 ? 'full' : ''), next = z.par[z.stars]
      const stars = el('b', 'stars', '★'.repeat(z.stars) + '☆'.repeat(3 - z.stars))
      stars.setAttribute('role', 'img')
      stars.setAttribute('aria-label', plural(z.stars, 'star') + ' of 3')
      const ghostTag = z.hasGhost ? '  ·  Ghost saved' : ''
      d.append(el('strong', '', z.name.replace(/ (Drift|Flat-out|Speed)$/i, '')), stars, el('small', '', [KIND[z.kind], z.area].filter(Boolean).join('  ·  ')), el('small', 'num', z.best === null ? 'Not driven yet' : Math.round(z.best) + unit + (next ? ', next star at ' + next : '') + ghostTag))
      grid.append(d)
    }
    return out
  }

  // ---- the shelf ----------------------------------------------------------------------------------
  function cupsPage() {
    const shelf = el('div', 'rr-shelf'), all = CUPS.flatMap((c) => cups.trophies(c.id)).filter((t) => t && t.place <= 3)
    for (const c of CUPS) {
      const list = cups.trophies(c.id), run = cups.run(c.id), mine = run && cups.table(c.id).find((r) => r.you), held = cups.perk(c.perk.id), box = el('div', 'rr-cup'), board = el('div', 'board')
      SEASONS.forEach((s, i) => {
        const t = list[i], metal = METALS[t?.place] ?? '', d = el('div')
        d.append(view.trophy(metal, c.name + ', season ' + (i + 1) + ': ' + (metal || 'no cup yet')), el('small', '', difficulty(s.difficulty).name))
        d.title = t ? nth(t.place) + ' with ' + plural(t.points, 'point') + ' in the ' + carName(t.vehicle) + ', ' + dateOf(t.at) : 'Season ' + (i + 1) + ' pays ' + money(prizeOf(c, i, 1)) + ' to the winner'
        board.append(d)
      })
      box.append(board, el('strong', '', c.name), el('small', 'state', run ? `Round ${run.rounds.length + 1} of ${c.rounds.length} is next` + (run.rounds.length ? ', you are ' + nth(mine.place) + ' with ' + plural(mine.points, 'point') : '') : list.some(Boolean) ? 'Best: ' + nth(min(...list.filter(Boolean).map((t) => t.place))) + ' place' : 'Not entered yet'))
      box.append(el('small', held ? 'perk held' : 'perk', (held ? 'Yours: ' : 'For the winner: ') + c.perk.text))
      shelf.append(box)
    }
    const out = [heading('The shelf', all.length ? plural(all.length, 'cup') + ' of ' + CUPS.length * SEASONS.length : 'Empty so far. Cups are on the job board in free roam: J, then C.'), shelf]
    if (SPECIAL_CUPS.length) {
      const specGrid = el('div', 'rr-shelf rr-special-cups')
      for (const c of SPECIAL_CUPS) {
        const list = cups.trophies(c.id), run = cups.run(c.id), mine = run && cups.table(c.id).find((r) => r.you), held = cups.perk(c.perk.id), box = el('div', 'rr-cup')
        const medalsRow = el('div', 'board')
        SEASONS.forEach((s, i) => {
          const t = list[i], metal = METALS[t?.place] ?? '', d = el('div')
          const badge = el('span', 'rr-spec-trophy ' + (metal || 'none'), metal ? metal.toUpperCase() : '—')
          d.append(badge, el('small', '', difficulty(s.difficulty).name))
          medalsRow.append(d)
        })
        box.append(medalsRow, el('strong', '', c.name), el('small', 'state', run ? `Round ${run.rounds.length + 1} of ${c.rounds.length} is next` + (run.rounds.length ? ', you are ' + nth(mine.place) + ' with ' + plural(mine.points, 'point') : '') : list.some(Boolean) ? 'Best: ' + nth(min(...list.filter(Boolean).map((t) => t.place))) + ' place' : 'Not entered yet'))
        box.append(el('small', held ? 'perk held' : 'perk', (held ? 'Yours: ' : 'For the winner: ') + c.perk.text))
        specGrid.append(box)
      }
      out.push(heading('Specialty series', SPECIAL_CUPS.length + ' series'), specGrid)
    }
    return out
  }

  // ---- outrun blacklist ---------------------------------------------------------------------------
  function outrunPage() {
    const bl = typeof outrun === 'function' ? outrun() : outrun
    if (!bl?.list?.length) return [none('Flash brights (F) behind a midnight runner in free roam to start the Outrun Blacklist.')]
    const head = heading('Outrun Blacklist', bl.defeated + ' of ' + bl.total + ' beaten' + (bl.crown ? '  ·  Midnight Crown active (+15% night)' : ''))
    const grid = el('div', 'rr-strips')
    for (const r of bl.list) {
      const d = el('div', r.defeated ? 'full' : '')
      d.append(
        el('strong', '', (r.defeated ? '✓ ' : '○ ') + r.name),
        el('b', 'stars', 'Class ' + r.klass),
        el('small', '', [r.crew, carName(r.vehicle)].filter(Boolean).join('  ·  ')),
        el('small', 'num', r.defeated ? 'Beaten ' + plural(r.wins, 'time') : 'Undefeated'),
      )
      grid.append(d)
    }
    const boss = bl.boss
    if (boss) {
      const bd = el('div', bl.bossDefeated ? 'full' : '')
      bd.append(
        el('strong', '', (bl.bossDefeated ? '★ ' : '⚡ ') + 'BOSS · ' + boss.name),
        el('b', 'stars', 'Class S'),
        el('small', '', boss.crew + '  ·  ' + carName(boss.build.vehicle)),
        el('small', 'num', bl.bossDefeated ? 'Beaten ' + plural(bl.bossWins, 'time') : bl.bossAvailable ? 'Unlocked — flash brights at night' : 'Beat all ' + bl.total + ' runners to unlock'),
      )
      grid.append(bd)
    }
    const crownLine = el('p', 'rr-line', bl.crown ? 'Midnight Crown held: +15% on night races and outruns.' : 'Beat all ' + bl.total + ' midnight runners to earn the Midnight Crown (+15% night race & outrun purse) and unlock the Boss Outrun.')
    return [head, crownLine, grid]
  }

  // ---- spin king pitch records --------------------------------------------------------------------
  function spinPage() {
    const list = typeof spin === 'function' ? spin() : spin
    if (!Array.isArray(list) || !list.length) return [none('Spin donuts at any of Gauteng’s 6 spin pitches in free roam to log pitch records.')]
    const crowns = list.filter((p) => p.crowned).length
    const head = heading('Spin King pitch records', crowns + ' of ' + list.length + ' crowns')
    const grid = el('div', 'rr-strips')
    for (const p of list) {
      const d = el('div', p.crowned ? 'full' : '')
      const stars = el('b', 'stars', p.crowned ? '★ KING' : '★'.repeat(p.stars) + '☆'.repeat(3 - p.stars))
      d.append(
        el('strong', '', p.name),
        stars,
        el('small', '', p.suburb + '  ·  King: ' + p.king.name),
        el('small', 'num', p.best === null ? 'No record yet (King: ' + p.king.target + ')' : 'Best ' + p.best + '  ·  King ' + p.king.target),
      )
      grid.append(d)
    }
    return [head, grid]
  }

  // ---- the last races -----------------------------------------------------------------------------
  function lastPage() {
    const lines = book.recent()
    if (!lines.length) return [none('Nothing yet. City sprints and freeway races are on the job board (J) in free roam.')]
    const list = el('ol', 'rr-log')
    for (const l of lines) {
      const li = el('li', !l.place ? 'out' : l.place === 1 && l.field > 1 ? 'won' : ''), what = el('span'), end = el('span', 'end')
      const mode = OTHER[l.mode] ?? [difficulty(l.difficulty).name, l.mode !== 'race' && raceMode(l.mode).name].filter(Boolean).join('  ·  ')
      li.append(el('i', '', !l.place ? 'Out' : l.field > 1 ? nth(l.place) : '–'))
      what.append(el('strong', '', l.name), el('small', '', [l.event, mode, l.heat && 'with heat', carName(l.vehicle), dateOf(l.at)].filter(Boolean).join('  ·  ')))
      end.append(el('b', '', l.place ? raceTime(l.time) : l.why || 'Not finished'), el('small', '', [l.best && 'New best', l.medal && MEDALS[l.medal].name + ' medal', l.paid && '+' + money(l.paid)].filter(Boolean).join('  ·  ')))
      li.append(what, end)
      list.append(li)
    }
    return [list]
  }

  // ---- all of it ----------------------------------------------------------------------------------
  function draw() {
    const t = book.totals(), bar = el('div', 'rr-tabs'), on = TABS.find(([id]) => id === tab) ?? TABS[0]
    for (const [id, label] of TABS) {
      const b = button('tab ' + id, 'rr-tab' + (id === on[0] ? ' on' : ''), () => { tab = id; sure = false; draw() }, [label])
      b.setAttribute('aria-pressed', String(id === on[0]))
      bar.append(b)
    }
    const sum = chips([[t.runs === 1 ? 'race' : 'races', String(t.runs)], ['won', String(t.wins)], ['podiums', String(t.podiums)], ...(t.longest ? [[(t.streak || t.longest) === 1 ? 'win in a row' : t.streak ? 'wins in a row now' : 'wins in a row at best', String(t.streak || t.longest)]] : [])])
    const metals = el('div', 'rr-metals')
    for (let m = 4; m > 0; m--) { const d = el('div'); d.append(view.medal(m), el('b', '', String(t.medals[m]))); metals.append(d) }
    sum.append(metals)
    root.replaceChildren(sum, bar, ...on[2]())
    return root
  }
  return {
    draw,
    node(which = tab) { tab = which; sure = false; return draw() },
    pick(which, id) { picked[which] = id },
  }
}
