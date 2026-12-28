// The two pages of the Papers about the law: the docket at the KSS, and the licence with its fines. What stands on them
// is worked out here from plain numbers; papers.js puts them in the panel.
//
//   docketFacts({ docket, bent, contacts, owns, heat })     what the KSS has on him and what he could do about it
//   licenceFacts({ licence, now, cash })                    points, fines with their deadlines, and what they come to
//   minutes(s)                                              a time of driving, in words
//   createLawPapers(h)                                      .pages() for the Papers, .due() rand owed now
import { ranks } from './wanted.js'
import { THRESHOLD, FORGIVE } from './cameras.js'

const { ceil, round, max, min } = Math
export const minutes = (s) => { const m = ceil(s / 60); return m <= 0 ? 'now' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') }

// What each level of the docket means on the road (wanted.js effectsByLevel), said once and plainly.
export const MEANS = [
  'No patrol knows the car. Stars go away and that is the end of it.',
  'They have a page on you. Cooldrinks cost a little more.',
  'A patrol that has a good look at the plates knows the car, and starts after it.',
  'They know the car sooner, and a chase opens at two stars.',
  'Roadblocks come quickly, and few officers still take a cooldrink from you.',
  'Every unit has the picture on the dash. A chase opens at three stars.',
]
export function docketFacts({ docket, bent, contacts, owns = () => false, heat = 0 }) {
  const r = bent.record, charges = Object.entries(docket.charges).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
  return {
    title: docket.title, level: docket.level, of: ranks.length - 1, points: round(docket.points), bar: docket.bar, next: docket.next, means: MEANS[docket.level], charges, total: charges.reduce((n, [, k]) => n + k, 0),
    marked: docket.marked ? ranks[docket.marked].title : '', shootings: docket.shootings,
    record: [['Cooldrinks taken', r.bribes], ['Turned down', r.refused], ['Undercover, it turned out', r.stings], ['Dockets lost', r.dockets], ['Calls to the dispatcher', r.calls]], paid: r.paid,
    people: ['dispatcher', 'clerk'].map((id) => {
      const has = owns(id), q = has ? bent.quote(id, { heat, level: docket.level, marked: docket.marked ?? 0 }) : null
      return { id, name: contacts[id].name, text: contacts[id].text, has, price: q?.ok ? q.price : 0, says: !has ? 'The black market sells the number: J, then M' : q.ok ? '' : q.why, key: id === 'clerk' ? 'E' : 'Q' }
    }),
  }
}

export function licenceFacts({ licence, now, cash = 0 }) {
  const fines = licence.owed(now).map((f) => ({ ...f, tone: f.half > 0 ? 'half' : f.order > 0 ? 'full' : 'order', says: f.half > 0 ? 'Half price for ' + minutes(f.half) + ' more, then the full sum' : f.order > 0 ? 'Full price now. In ' + minutes(f.order) + ' it becomes an order, and any unit may stop you for it' : 'An enforcement order: any unit that sees the car stops it' }))
  const due = fines.reduce((n, f) => n + f.due, 0), out = licence.suspended(now), points = licence.points
  return {
    points, of: THRESHOLD, suspended: out, back: out ? licence.back(now) : 0, fades: licence.fades(now), fines, due, saved: fines.reduce((n, f) => n + f.fine - f.due, 0), can: cash >= due,
    // licence.pay() takes them from the top and skips what the wallet does not cover.
    some: fines.reduce((left, f) => (left >= f.due ? left - f.due : left), cash) < cash,
    state: out ? 'Suspended' : points > THRESHOLD - 4 ? 'Nearly gone' : points ? 'Yours, with a mark or two' : 'Clean',
  }
}

export function createLawPapers(h) {
  const { el, button, money } = h
  const facts = () => licenceFacts({ licence: h.licence, now: h.played, cash: h.wallet.cash })
  const line = (left, right, small = '', cls = '') => { const r = el('div', 'rw-line' + (cls ? ' ' + cls : '')); r.append(el('span', '', left), el('b', '', right), ...(small ? [el('small', '', small)] : [])); return r }
  const meter = (share, cls = '') => { const m = el('div', 'go-bar ' + cls), i = el('i'); i.style.width = round(max(0, min(1, share)) * 100) + '%'; m.append(i); return m }

  function docketPage() {
    const d = docketFacts({ docket: h.docket, bent: h.bent, contacts: h.contacts, owns: (id) => h.fame.owns(id), heat: h.chase.heat }), chips = el('div', 'rw-status'), out = []
    chips.append(h.chip('What they call you', d.title), h.chip('Level', d.level + ' of ' + d.of), h.chip(d.next ? 'To ' + d.next.title : 'There is no higher', d.next ? d.next.need + ' points' : d.points + ' points'), h.chip('Charges', String(d.total)), h.chip('Shootings', String(d.shootings)))
    out.push(chips, meter(d.bar, 'law'), el('p', '', d.means + (d.marked ? ' A shooting stays on file: it does not go below ' + d.marked + ' any more, whoever you know.' : '')))
    const two = el('div', 'rw-two'), left = el('div'), right = el('div'), list = el('div', 'rw-bars out'), most = max(1, ...d.charges.map(([, n]) => n))
    for (const [name, n] of d.charges) { const r = el('div'), bar = el('i'); bar.style.width = max(2, round((n / most) * 100)) + '%'; r.append(el('span', '', name), el('b', '', '×' + n), bar); list.append(r) }
    left.append(el('h3', 'rw-sec', 'What it says'), d.charges.length ? list : el('p', 'rw-none', d.points ? 'Old business. No charge that still has a name.' : 'Nothing. The folder is empty.'))
    right.append(el('h3', 'rw-sec', 'Under the table'), ...d.record.map(([k, n]) => line(k, String(n))), line('All of it together', money(d.paid)))
    two.append(left, right)
    out.push(two, el('h3', 'rw-sec', 'People you could phone'))
    for (const p of d.people) out.push(line(p.name, !p.has ? 'No number' : p.price ? money(p.price) + '  ·  ' + p.key + ' twice, on the road' : 'Not now', p.text + (p.says ? ' ' + p.says + (/[.]$/.test(p.says) ? '' : '.') : ''), p.has && p.price ? 'open' : ''))
    out.push(el('p', '', 'Points go down while you lie low in a hideout, but the level only comes down when the clerk loses the docket or a magistrate strikes it out.'))
    return out
  }

  function licencePage() {
    const l = facts(), chips = el('div', 'rw-status'), out = [], n = l.fines.length, plates = h.nightOut?.inv?.count?.('plates') ?? 0, cloned = max(0, (h.tools?.cloned ?? 0) - h.now)
    chips.append(h.chip('Licence', l.state), h.chip('Demerit points', l.points + ' of ' + l.of), h.chip(l.suspended ? 'You may drive again in' : 'Next point falls away in', l.suspended ? minutes(l.back) : l.points ? minutes(l.fades) : '—'), h.chip('Plates', h.plate()), h.chip('To pay', l.due ? money(l.due) : 'Nothing'))
    out.push(chips, meter(l.points / l.of, l.points > l.of - 4 ? 'law' : ''))
    if (l.suspended) out.push(el('p', 'rw-owing', 'Over twelve points. Until it is back you drive without a licence, and the next camera makes it longer.'))
    out.push(el('h3', 'rw-sec', n ? 'Traffic fines  ·  ' + n : 'Traffic fines'))
    if (!n) out.push(el('p', 'rw-none', 'No fines. The cameras are the boxes on poles beside the main roads.'))
    for (const f of l.fines) out.push(line(f.label, money(f.due), f.says + (f.due < f.fine ? ' of ' + money(f.fine) : ''), 'fine ' + f.tone))
    if (n) {
      const b = button(l.can ? 'Pay ' + (n > 1 ? 'all ' + n + ':  ' : '') + money(l.due) + (l.saved ? '  ·  ' + money(l.saved) + ' saved' : '') : l.some ? 'Pay what the wallet covers' : 'Not enough in the wallet: ' + money(l.due) + ' is due', () => { h.payFines(); h.features.get('papers').open('Licence') }, 'rw-pay')
      b.disabled = !l.some
      out.push(b)
    }
    out.push(el('h3', 'rw-sec', 'Plates'), line(h.plate(), cloned ? 'Cloned  ·  ' + minutes(cloned) + ' more' : 'Your own', cloned ? 'They are looking for somebody else’s car.' : 'A patrol reads them from close by once you are on file. In a hideout a cloned set makes them look for another car.'), line('Cloned sets in the boot', String(plates), plates ? 'I opens the boot. Put them on while nobody can see you.' : 'Sold on the black market and by people who do not give a name.'))
    out.push(el('p', '', 'Up to 10 over is let go. After that a camera costs R250 to R1 500 and up to five points, and far over is a summons: six points and a line on the docket. More than twelve points and the licence is gone for a while. A point falls away for every ' + FORGIVE / 60 + ' clean minutes of driving.'))
    return out
  }
  return { due: () => facts().due, pages: () => [{ tab: 'Docket', at: 40, body: docketPage }, { tab: 'Licence', part: 'Licence', at: 41, body: licencePage }] }
}
