// The Papers page (F10, or the menu): what a player looks up instead of waiting for it to be said. It has the
// money, the law (lawpapers.js) and the last messages of its own; other features add their page through papers() (features.js):
//
//   papers() → [{ tab, at, body() }]   tab: its name on the bar   at: its place there (Money 10, Messages 90)
//                                      body(): the nodes of the page, made when it is opened
//                                      part: its name among several pages that share the tab
//
//   papers.open(tab)   from anywhere; papers.redraw() after something on the page changed
import { SOURCES, COSTS, CONTRACTS, WASH } from './money.js'
import { createLawPapers } from './lawpapers.js'

// A dozen pages do not fit on one bar, least of all on a phone. They hang together in a few folders: the first row is
// the folders, the second the pages of the open one. A page nobody has a place for goes under More.
export const FOLDERS = [['Money', ['Money']], ['The road', ['Taxi', 'Races', 'Ladder', 'Drag nights']], ['The law', ['Docket', 'Licence', 'Court', 'KSS']], ['The story', ['Story']], ['Business', ['Empire', 'Trade', 'Kasi', 'Property']], ['Notes', ['My car', 'Grid and weather', 'Keys', 'Messages']]]
export function folders(pages) {
  const put = new Set(), out = []
  for (const [name, tabs] of FOLDERS) {
    const here = tabs.map((t) => pages.find((p) => p.tab === t)).filter(Boolean)
    for (const p of here) put.add(p)
    if (here.length) out.push({ name, pages: here })
  }
  const rest = pages.filter((p) => !put.has(p))
  if (rest.length) out.push({ name: 'More', pages: rest })
  return out
}

// Pages with the same tab share it: each is a part of it, with a name of its own (part), on a row under the pages.
export function join(pages) {
  const out = []
  for (const p of [...pages].sort((a, b) => a.at - b.at)) {
    const there = out.find((x) => x.tab === p.tab)
    if (there) there.parts.push(p)
    else out.push({ tab: p.tab, at: p.at, parts: [p] })
  }
  return out
}

const { max, round, ceil } = Math

export function createPapers(h) {
  const { el, button, panel, money, book, wallet } = h
  const law = createLawPapers(h)
  let tab = 'Money', part = '', span = 'run'

  // Bars, the longest first: what, how much, and its share of the longest.
  function bars(sums, names, tone) {
    const rows = Object.entries(sums).sort((a, b) => b[1] - a[1]), most = max(1, ...rows.map(([, n]) => n))
    const box = el('div', 'rw-bars ' + tone)
    for (const [k, n] of rows) {
      const row = el('div'), bar = el('i')
      bar.style.width = max(1, round((n / most) * 100)) + '%'
      row.append(el('span', '', names[k] ?? k), el('b', '', money(n)), bar)
      box.append(row)
    }
    return rows.length ? box : el('p', 'rw-none', 'Nothing yet.')
  }
  const total = (sums) => Object.values(sums).reduce((n, v) => n + v, 0)

  function moneyPage() {
    const into = book.by(span), out = book.out(span), out_ = []
    const chips = el('div', 'rw-status')
    chips.append(h.chip('In the wallet', money(wallet.cash)), h.chip('Hot money', money(book.hot)), h.chip('In', money(total(into))), h.chip('Out', money(total(out))))
    const which = el('div', 'rw-tabs')
    for (const [id, label] of [['run', 'Since the garage'], ['life', 'Ever']]) {
      const b = button(label, () => { span = id; open('Money') }, span === id ? 'rw-tab active' : 'rw-tab')
      b.setAttribute('aria-pressed', String(span === id))
      which.append(b)
    }
    const two = el('div', 'rw-two'), left = el('div'), right = el('div')
    left.append(el('h3', 'rw-sec', 'Where it comes from'), bars(into, SOURCES, 'in'))
    right.append(el('h3', 'rw-sec', 'What it goes on'), bars(out, COSTS, 'out'))
    two.append(left, right)
    out_.push(chips, which, two)
    // Hot money: only there when there is some, or when a contract could bring it.
    const can = book.washable()
    // Once he has a front of his own, the washing is done there and the cousin is out of work: one wash, one page (empirePages.js).
    if (book.hot && h.empire?.owned?.()?.length) {
      out_.push(el('h3', 'rw-sec', 'Hot money'), el('p', '', 'Notes from a motorcade contract, with numbers somebody wrote down. The black market takes them as they are. A dealer, a garage or a court does not. Your own wash does it for less than the cousin with the car washes.'),
        button('To your own wash  ·  F4', () => h.features.get('empire').pages.office('money')))
    } else if (book.hot) {
      out_.push(el('h3', 'rw-sec', 'Hot money'), el('p', '', 'Notes from a motorcade contract, with numbers somebody wrote down. The black market takes them as they are. A dealer, a garage or a court does not: wash them first. A cousin with three car washes does up to ' + money(WASH.day) + ' a day and keeps ' + round(WASH.fee * 100) + ' in every hundred.'))
      const b = button(can ? 'Wash ' + money(can) + '  →  ' + money(can - ceil(can * WASH.fee)) : 'He has all he can wash today. Come back tomorrow', () => {
        const r = book.wash(can)
        if (!r.ok) return
        h.pay(r.net, 'Out of the wash', 'contracts')
        open('Money')
      })
      b.disabled = !can
      out_.push(b)
    }
    out_.push(el('h3', 'rw-sec', 'The three big contracts'))
    for (const [id, c] of Object.entries(CONTRACTS)) {
      const j = h.JOBS.find((x) => x.id === id), now = book.contract(id, { level: h.fame.level }), row = el('div', 'rw-line')
      row.append(el('span', '', j?.name ?? id), el('b', '', money(j?.pay ?? 0)),
        el('small', '', now.open ? 'Open: on the job board, under Minister' : now.needs.length ? 'Needs ' + now.needs.join(' and ') : 'They deal again in ' + ceil(now.wait / 60) + ' min of driving'))
      row.classList.toggle('open', now.open)
      out_.push(row)
    }
    out_.push(el('p', '', 'Break a motorcade and take the dossier: ' + book.convoys + ' so far. A tenth of what a contract pays is clean.'))
    return out_
  }

  function messagePage() {
    const lines = h.toasts.log.reverse()
    if (!lines.length) return [el('p', 'rw-none', 'Nothing has been said yet.')]
    const list = el('div', 'rw-log')
    for (const l of lines) {
      const row = el('p', l.level)
      row.append(el('small', '', l.stamp ?? ''), el('span', '', l.text))
      list.append(row)
    }
    return [el('p', '', 'The last ' + lines.length + ' things on the screen, the newest first.'), list]
  }

  const own = [{ tab: 'Money', at: 10, body: moneyPage }, { tab: 'Messages', at: 90, body: messagePage }]
  function open(which = tab) {
    const pages = join(own.concat(law.pages(), h.features.gather('papers')))
    // By the name of the page, or of a part of it.
    const page = pages.find((p) => p.tab === which) ?? pages.find((p) => p.parts.some((x) => x.part === which)) ?? pages[0]
    const shown = page.parts.find((x) => x.part === which) ?? page.parts.find((x) => tab === page.tab && x.part === part) ?? page.parts[0]
    tab = page.tab
    part = shown.part ?? ''
    const all = folders(pages), here = all.find((f) => f.pages.includes(page)), owing = law.due() > 0
    const row = (list, cls, on, to, due) => {
      const bar = el('div', cls)
      for (const x of list) {
        const b = button(x.name ?? x.tab, () => { open(to(x)); h.$('panel').querySelector('.' + cls.split(' ')[0] + ' .active')?.focus({ preventScroll: true }) }, (on(x) ? 'rw-tab active' : 'rw-tab') + (due(x) ? ' rw-due' : ''))
        b.setAttribute('aria-pressed', String(on(x)))
        bar.append(b)
      }
      return bar
    }
    // A folder opens on its first page, the law where something is to be paid.
    const bars = [row(all, 'rw-tabs', (f) => f === here, (f) => (f.name === 'The law' && owing ? 'Licence' : f.pages[0].tab), (f) => f.name === 'The law' && owing)]
    if (here.pages.length > 1) bars.push(row(here.pages, 'rw-sorts rw-pages', (p) => p === page, (p) => p.tab, (p) => p.tab === 'Licence' && owing))
    if (page.parts.length > 1) bars.push(row(page.parts.map((x) => ({ ...x, name: x.part })), 'rw-sorts rw-parts', (x) => x.part === part, (x) => x.part, () => false))
    panel('Papers', [...bars, ...shown.body(), button('Back', h.closePanel, 'rw-main')])
    h.$('panel').dataset.menu = 'papers'
  }

  return {
    open, redraw: () => { if (h.$('panel').dataset.menu === 'papers' && !h.$('panel').hidden) open(tab) },
    key(e) {
      if (e.code !== 'F10') return false
      e.preventDefault()
      open()
      return true
    },
    // What is to be paid shows on the row itself, in red, and brings it up under Resume where it is seen.
    menu({ go }) {
      const due = law.due(), b = go('Papers', 'F10', () => (due ? open('Licence') : open()), due ? 'rw-due' : '')
      if (due) b.firstChild.append(el('em', '', money(due) + ' due'))
      return [{ group: 'go', first: due > 0, rows: [b] }]
    },
  }
}