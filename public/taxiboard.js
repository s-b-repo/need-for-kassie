// The taxi trade on paper: its part of the job board, its page in Papers and its ranks on the Tab map (features.js jobs,
// papers and map). It shows what taxiwork.js and taxi.js know, and presses their buttons; it decides nothing itself.
import { LADDER, PAYS, PERMIT, SEATS, SIGNS, HOME, expressFare } from './taxi.js'
import { ASSOCIATIONS, OPEN } from './taxiassoc.js'
import { DRIVEN } from './taxifleet.js'

const { ceil, floor, max, round } = Math
const people = (n) => n + (n === 1 ? ' person' : ' people')
const small = (text) => text.replace(/^./, (c) => c.toLowerCase())

export function createTaxiBoard(h, work) {
  const { el, tags, button, money } = h, { taxi } = work
  const range = (lengths) => { const r10 = (n) => 10 * round((n * taxi.rate * work.feud.fare) / 10); return money(r10(PAYS[lengths[0]][0])) + '–' + money(r10(PAYS[lengths.at(-1)][1])) }
  const minutes = (seconds) => { const m = ceil(seconds / 60); return m >= 60 ? floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '') : m + ' min' }
  function row(title, text, facts, fn, { key = '', off = false } = {}) {
    const b = button('', fn)
    if (key) b.dataset.key = key
    b.disabled = off
    b.append(el('strong', '', (key ? key + '  ' : '') + title), el('small', '', text), tags(facts.filter(Boolean)))
    return b
  }
  const again = () => h.jobBoard()

  const kerb = () => row('Load here', 'The few people who wait where you stand get in, and the way is chosen for you. More put up a hand on the road.', [['pay', range(['kerb'])], ['', '5 to 7 people'], ['', 'Starts now']], () => { work.kerb() }, { key: '1' })
  function rankRow({ r, d }) {
    const lines = work.linesOf(r), open = lines.filter((l) => l.length !== 'long' || taxi.long), n = work.queueAt(r), here = work.here() === r, shut = work.feud.closed(r), owner = work.feud.say(r)
    return row(r.name + (taxi.home === r.id ? '  ·  Home' : ''), lines.map((l) => l.name).join('  ·  '), [['pay', range(open.map((l) => l.length))], ['', n + (n === 1 ? ' waits' : ' wait')], owner && [/tension [4-9]\d|tension 100/.test(owner) ? 'risk' : '', owner],
      shut ? ['risk', 'Closed for ' + ceil(shut / 60) + ' min'] : ['', here ? 'Load' : work.km(d)]], () => { if (here) work.offer(); else work.guide(r) }, { off: shut > 0 && here })
  }
  function charterRow() {
    if (!taxi.mayCharter) return null
    const p = work.party()
    if (taxi.chartered === h.day) return row('Charter', 'One a day is what the trade allows. The next party phones tomorrow.', [['', 'Tomorrow']], () => {}, { off: true })
    return p.open ? row(p.c.name, p.c.text + ' ' + p.c.rule + '.', [['pay', money(p.pay)], ['', 'To ' + p.to], ['', work.km(p.metres)], ['risk', 'Or half']], () => { work.charter() }) : null
  }
  function expressRows() {
    if (!taxi.long || !work.expressFrom) return []
    const here = work.here(), sur = work.surcharge?.() ?? 0
    const list = here ? work.expressFrom(here) : work.expressFrom(null).slice(0, 2)
    return list.map((e) => {
      const fromRank = work.rankOf(e.from), atFrom = here?.id === e.from, kmEst = round((e.straight * 1.35) / 1000)
      return row(e.label, 'Inter-city express corridor: higher highway fares, straight run to ' + e.name + '.',
        [['pay', money(expressFare(e.straight * 1.35, e.fareMult, sur)) + '/seat'], ['', kmEst + ' km'], ['', atFrom ? 'Load now' : 'From ' + (fromRank?.name ?? e.from)]],
        () => { if (atFrom) { h.closePanel(); work.take(e) } else if (fromRank) work.guide(fromRank) })
    })
  }
  function permitRow() {
    const left = taxi.permitLeft(h.played), broke = h.wallet.cash < PERMIT.price
    return row('Taxi permit', left > 0 ? 'Good for ' + minutes(left) + ' of driving. Another one is put on top of it.' : 'KSS counts heads now and then. Without a permit that is ' + (taxi.warned ? 'R2 000.' : 'a warning once, and R2 000 after that.'),
      [['', money(PERMIT.price)], ['', PERMIT.minutes / 60 + ' h of driving'], broke && ['risk', 'Not enough money']], () => {
        if (!h.charge(PERMIT.price, 'Taxi permit', 'people')) return
        taxi.renew(h.played)
        h.stage.play('cash', 0.5, 1)
        again()
      }, { off: broke })
  }
  const helperRow = () => taxi.mayHelp && row('A helper in the front seat', 'Takes the money and gives the change, so nobody asks you anything at a robot. Keeps ten rand in every hundred.', [['', taxi.helper ? 'Rides with you' : 'Stays at home'], ['', taxi.helper ? 'Let him go' : 'Take him along']], () => { taxi.helper = !taxi.helper; again() })
  function homeRow() {
    const r = work.here()
    if (!taxi.mayHome || !r || taxi.home === r.id || taxi.step >= LADDER.length - 1) return null
    return row('Make ' + r.name + ' home', 'People there wait for your taxi and not for another: a queue that fills a quarter faster.', [['', '+' + round((HOME - 1) * 100) + ' % people'], taxi.home && ['', 'Now: ' + (work.rankOf(taxi.home)?.name ?? '')]], () => { taxi.setHome(r.id); taxi.save(); again() })
  }
  const where = () => {
    const next = taxi.next
    return el('p', '', taxi.rank.name + '  ·  ' + people(taxi.carried) + ' carried  ·  pay ×' + taxi.rate + (next ? '. ' + next.left + ' more for ' + next.name + ': ' + small(next.gives) + '.' : '. There is no step above it.') + (work.feud.assoc.side ? ' ' + work.feud.mine() : ''))
  }

  // ---- the page in Papers ---------------------------------------------------------------------------------------
  function line(name, value, text, open = false) {
    const p = el('div', 'rw-line' + (open ? ' open' : ''))
    p.append(el('span', '', name), el('b', '', value), el('small', '', text))
    return p
  }
  // The page of the trade, and next to it his own taxis once he may have them (taxifleetlife.js).
  const page = () => { const fleet = h.features.get('fleet'); return fleet?.open ? fleet.beside(trade) : trade() }
  function trade() {
    const out = [], chips = el('div', 'rw-status'), next = taxi.next, left = taxi.permitLeft(h.played)
    chips.append(h.chip('Standing', taxi.rank.name), h.chip('Carried', people(taxi.carried)), h.chip('Trips', taxi.trips + (taxi.trips ? '  ·  ' + round((100 * taxi.clean) / taxi.trips) + ' % clean' : '')),
      h.chip('Best trip', taxi.best ? money(taxi.best) : '—'), h.chip('Earned', money(taxi.earned)), h.chip('Permit', left > 0 ? minutes(left) : 'None'))
    out.push(chips)
    const two = el('div', 'rw-two'), way = el('div'), lines = el('div')
    way.append(el('h3', 'rw-sec', 'From spare driver to line legend'))
    if (next) {
      const bars = el('div', 'rw-bars'), r = el('div'), bar = el('i')
      bar.style.width = max(1, round((100 * taxi.carried) / next.at)) + '%'
      r.append(el('span', '', next.left + ' more for ' + next.name), el('b', '', taxi.carried + ' of ' + next.at), bar)
      bars.append(r)
      way.append(bars)
    }
    LADDER.forEach((s, i) => way.append(line(s.name, '×' + s.rate, (s.at ? 'From ' + s.at + ' people  ·  ' : '') + s.gives, i === taxi.step)))
    lines.append(el('h3', 'rw-sec', 'Lines you have driven'))
    const driven = Object.entries(taxi.routes).sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1])
    if (!driven.length) lines.append(el('p', 'rw-none', 'None yet. Stop at a rank, pick a line and fill the taxi.'))
    for (const [id, [n, best]] of driven.slice(0, 10)) {
      const [from, to] = id.split('>'), r = work.rankOf(from), l = r && work.linesOf(r).find((x) => x.id === id)
      const ready = n >= DRIVEN, shown = Math.min(DRIVEN, n)
      const rowEl = line((r?.at ?? from) + '  →  ' + (l?.name ?? to), money(best), n + (n === 1 ? ' trip' : ' trips') + '  ·  Fleet ' + shown + '/' + DRIVEN + (ready ? ' ✓' : '') + (l ? '  ·  ' + SIGNS[l.sign].name : ''), ready)
      const barWrap = el('div', 'go-bar'), barFill = el('i')
      barFill.style.width = max(4, round((100 * shown) / DRIVEN)) + '%'
      barWrap.append(barFill)
      rowEl.append(barWrap)
      lines.append(rowEl)
    }
    if (driven.length > 10) lines.append(el('p', '', 'And ' + (driven.length - 10) + ' more.'))
    two.append(way, lines)
    out.push(...work.feud.pages(), two)
    if (!work.driving()) out.push(el('p', '', 'The trade is for the Vaya 16: ' + SEATS + ' seats and a sliding door. It stands in the garage.'))
    return out
  }

  return {
    page,
    jobs({ tab }) {
      const driving = work.driving(), rows = [], mine = tab === 'taxi'
      if (tab === 'all' || mine) {
        const sur = work.surcharge?.() ?? 0
        rows.push(where(), ...work.feud.news().map((n) => el('p', 'tx-news', n)), ...(sur ? [el('p', 'tx-news', 'Petrol-hike fare adjustment active: +R' + sur + ' per seat.')] : []))
        if (driving) rows.push(kerb(), ...work.feud.urgent(row), charterRow(), ...(mine ? expressRows() : []), ...work.nearest(mine ? 5 : 3).map(rankRow))
        else rows.push(el('p', '', 'Take the Vaya 16 for this: ' + SEATS + ' seats, a sliding door and people who know where they are going.'))
        if (mine && driving) rows.push(permitRow(), work.writer.row(row), helperRow(), homeRow(), ...work.feud.rows(row, again))
      }
      const out = [{ tab: 'taxi', label: 'Taxi', title: 'Taxi', first: true, rows: rows.filter(Boolean) }]
      // The work tab has the load that starts at once; its key works there too.
      if (tab === 'work' && driving) out.push({ tab, title: 'Taxi', first: true, rows: [kerb()] })
      return out
    },
    papers: () => [{ tab: 'Taxi', at: 20, body: page }],
    // A little taxi at every rank, in the colour of whoever runs it, and in a corner who that is.
    map(g, { X, Y, height }) {
      g.lineWidth = 2.5
      g.strokeStyle = '#061020'
      for (const r of work.ranks) {
        const x = X(r.x), y = Y(-r.z), w = r.kind === 'rank' ? 5.5 : 4
        g.fillStyle = work.colour(r)
        g.beginPath()
        g.roundRect(x - w, y - w * 0.62, 2 * w, w * 1.24, 1.6)
        g.stroke()
        g.fill()
        if (r.kind !== 'rank') continue
        g.fillStyle = '#061020'
        g.fillRect(x - w * 0.55, y - w * 0.3, w * 1.1, w * 0.36)
      }
      const mine = taxi.home && work.rankOf(taxi.home)
      if (mine) { g.strokeStyle = '#ffffff'; g.lineWidth = 1.6; g.beginPath(); g.arc(X(mine.x), Y(-mine.z), 9, 0, 7); g.stroke() }
      g.font = '700 15px Space, sans-serif'
      const names = Object.values(ASSOCIATIONS).map((a) => [a.name, a.colour]).concat([['Open to all', OPEN]])
      names.forEach(([name, colour], i) => {
        const y = height - 22 * (names.length - i) + 4
        g.fillStyle = colour
        g.beginPath()
        g.roundRect(16, y - 9, 13, 8, 2)
        g.fill()
        g.fillText(name, 36, y)
      })
    },
  }
}
