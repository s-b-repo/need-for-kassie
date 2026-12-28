// The race book on the page: a course drawn as a line, the medals, the wall at the start line, the standings and
// splits after a race, and the pages of records. Only elements, no world and no rules, so the panels of the open
// world, the Papers page and the garage's Records dialog show the same things in the same way.
//
//   const view = createRaceView({ el, money, carName })   el(tag, class, text), money(n), carName(vehicle)
//   raceTime(seconds)   '1:42.3'       split(seconds)   '−0.6 s', and lead(seconds) its colour: 'good', 'bad' or ''
import { MEDALS, medalPay, wall, tenth } from './racebook.js'
import { difficulty, nth } from './racepay.js'
import { raceMode } from './racemodes.js'

const { round, floor, min, max, abs, cos, hypot, ceil, PI } = Math

export const raceTime = (t) => { const d = round(tenth(max(0, t)) * 10); return floor(d / 600) + ':' + String(floor((d % 600) / 10)).padStart(2, '0') + '.' + (d % 10) }
export function split(d) {
  const a = tenth(abs(d))
  if (!a) return 'level'
  return (d < 0 ? '−' : '+') + (a < 60 ? a.toFixed(1) + ' s' : raceTime(a))
}
export const lead = (d) => (d === null || !tenth(abs(d)) ? '' : d < 0 ? 'good' : 'bad')
export const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)
export const withA = (name) => (/^[aeiou]/i.test(name) ? 'an ' : 'a ') + name
// 'Bronze, silver and gold'; names keep their capitals (small: false)
export const listed = (words, small = true) => words.map((w, i) => (i && small ? w.toLowerCase() : w)).join(', ').replace(/, ([^,]*)$/, ' and $1')

const SVG = 'http://www.w3.org/2000/svg'
const ROWS = 11 // of splits: as many as there is room for beside the standings of a freeway race

export function createRaceView({ el, money, carName = (i) => 'Car ' + i, doc = document }) {
  if (!doc.getElementById('races-style')) {
    const link = doc.createElement('link')
    link.id = 'races-style'
    link.rel = 'stylesheet'
    link.href = new URL('./races.css', import.meta.url).pathname
    doc.head.append(link)
  }
  const svg = (tag, attrs = {}, text) => {
    const n = doc.createElementNS(SVG, tag)
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v)
    if (text !== undefined) n.textContent = text
    return n
  }
  // Fits points into a box and gives back what turns one of them into a place on the picture.
  function fit(points, width, height, pad) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const [x, y] of points) { x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y) }
    const k = min((width - 2 * pad) / max(1e-9, x1 - x0), (height - 2 * pad) / max(1e-9, y1 - y0))
    const dx = (width - (x1 - x0) * k) / 2, dy = (height - (y1 - y0) * k) / 2
    return ([x, y]) => [round((dx + (x - x0) * k) * 10) / 10, round((dy + (y - y0) * k) * 10) / 10]
  }
  // The planned line, coloured by the speed its bends allow: green flat out, amber for a lift, red for hard
  // braking. at(s) gives { x, z } on it, speed(s) the speed allowed there, stops the gates' distances.
  function course({ len, at, speed, stops, name = '' }, { width = 420, height = 250 } = {}) {
    const n = min(280, max(60, ceil(len / 9))), points = []
    for (let i = 0; i <= n; i++) { const p = at((len * i) / n); points.push([p.x, p.z]) }
    const to = fit(points, width, height, 20), box = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'rc-course', role: 'img', 'aria-label': 'The course of ' + name })
    const xy = points.map(to)
    box.append(svg('path', { class: 'under', d: 'M' + xy.map((p) => p.join(' ')).join('L') }))
    const toneOf = (i) => { const v = speed((len * i) / n); return v < 15 ? 'slow' : v < 27 ? 'mid' : 'fast' }
    for (let i = 0; i < n;) {
      const tone = toneOf(i)
      let j = i + 1
      while (j < n && toneOf(j) === tone) j++
      box.append(svg('path', { class: tone, d: 'M' + xy.slice(i, j + 1).map((p) => p.join(' ')).join('L') }))
      i = j
    }
    // With many gates only every so many has room for its number.
    const every = ceil(stops.length / 16)
    stops.forEach((s, i) => {
      if (i === stops.length - 1) return
      const [x, y] = to(Object.values(at(s)).slice(0, 2))
      box.append(svg('circle', { class: 'gate', cx: x, cy: y, r: every > 1 ? 2.5 : 7 }))
      if (every === 1) box.append(svg('text', { x, y: y + 3.4 }, i + 1))
    })
    const [sx, sy] = xy[0], [fx, fy] = xy[n]
    box.append(svg('rect', { class: 'finish', x: fx - 6, y: fy - 6, width: 12, height: 12, rx: 2 }), svg('path', { class: 'check', d: `M${fx - 6} ${fy - 6}h6v12h6v-6h-12z` }), svg('circle', { class: 'start', cx: sx, cy: sy, r: 7 }))
    return box
  }
  // A course nobody has laid out yet, from its gates alone ([latitude, longitude]): enough to know it by.
  function outline(gates, { width = 92, height = 60 } = {}) {
    const flat = cos((gates[0][0] * PI) / 180), points = gates.map(([la, lo]) => [lo * flat, -la]), xy = points.map(fit(points, width, height, 8))
    const box = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'rc-outline', 'aria-hidden': 'true' })
    box.append(svg('path', { d: 'M' + xy.map((p) => p.join(' ')).join('L') }), svg('circle', { class: 'start', cx: xy[0][0], cy: xy[0][1], r: 3.4 }), svg('circle', { class: 'end', cx: xy.at(-1)[0], cy: xy.at(-1)[1], r: 3.4 }))
    return box
  }

  const medal = (m, title = '') => { const n = el('span', 'rc-medal m' + m); n.title = title || MEDALS[m].name; n.setAttribute('role', 'img'); n.setAttribute('aria-label', title || MEDALS[m].name); return n }
  // The four medals with their times: those held are lit, and what the next one still pays stands under it.
  function medals(times, held, metres) {
    const box = el('div', 'rc-medals')
    times.forEach((t, i) => {
      const m = i + 1, d = el('div', m <= held ? 'have' : m === held + 1 ? 'next' : '')
      d.append(medal(m), el('b', '', raceTime(t)), el('small', '', m <= held ? MEDALS[m].name : money(medalPay(m, metres))))
      box.append(d)
    })
    return box
  }
  // What a run was driven in, in a few words.
  const how = (r) => [carName(r.vehicle), r.mode === 'ministers' ? 'against the ministers' : r.mode === 'race' ? difficulty(r.difficulty).name : raceMode(r.mode).name + (r.mode === 'attack' ? '' : ', ' + difficulty(r.difficulty).name), r.night > 0.5 && r.mode !== 'dark' && 'by night', r.wet > 0.4 && 'in the wet', r.heat && 'with heat'].filter(Boolean).join('  ·  ')
  function wallList(id, ideal, town, best, most = 9) {
    const { rows, rank } = wall(id, ideal, town, best), box = el('ol', 'rc-wall')
    // With little room: the three at the top, and the player with who is next to beat.
    const show = rows.length <= most ? rows.map((_, i) => i) : [...new Set([0, 1, 2, rank ? rank - 2 : rows.length - 1, rank ? rank - 1 : 0])].filter((i) => i >= 0).sort((a, b) => a - b).slice(0, most)
    for (const i of show) {
      const r = rows[i], li = el('li', r.you ? 'you' : '')
      li.append(el('i', '', String(i + 1)), el('span', '', r.name), el('b', '', raceTime(r.time)))
      box.append(li)
    }
    return box
  }
  // The rows of racemodes.js raceOrder. about: still on the road, so the time is a guess. points: of a cup (cups.js
  // pointsOf), by the id of a row.
  function standings(rows, points = null) {
    // The gaps are those between the times as they read here, so that they add up.
    const box = el('ol', 'rc-stand' + (points ? ' cup' : '')), behind = (r) => tenth(tenth(r.time) - tenth(rows[0].time))
    for (const r of rows) {
      const out = r.out !== null, li = el('li', [r.you && 'you', out && 'out'].filter(Boolean).join(' ')), who = el('span')
      who.append(el('strong', '', r.name), el('small', '', [r.crew, r.car].filter(Boolean).join('  ·  ')))
      const t = el('span', 'time')
      t.append(el('b', '', out ? 'Out' : r.time === null ? 'Running' : (r.about ? 'about ' : '') + raceTime(r.time)), el('small', '', out ? (r.out ? 'at gate ' + r.out : 'before gate 1') : r.gap ? split(behind(r)) : ''))
      li.append(el('i', '', out && !r.cut ? '–' : String(r.place)), who, t)
      const p = points?.get(r.id)
      if (p) { const got = el('span', 'got' + (p.points ? '' : ' none'), p.points ? '+' + p.points : '0'); got.append(el('small', '', [p.fast && 'quickest', p.clean && 'clean'].filter(Boolean).join(', '))); li.append(got) }
      box.append(li)
    }
    return box
  }
  // The time at every gate, against the run it was held to. sectors: the quickest yet; home: the last one is the finish.
  // On a long freeway only every second gate, or every fifth: the list ends with the last one all the same.
  function splits(times, ref, { sectors = null, home = true } = {}) {
    const box = el('div', 'rc-splits'), every = times.length <= ROWS ? 1 : ceil((times.length - 1) / (ROWS - 1))
    times.forEach((t, i) => {
      if ((i + 1) % every && i !== times.length - 1) return
      const d = ref?.splits?.[i] !== undefined ? t - ref.splits[i] : null, row = el('div', sectors?.[i] !== undefined && t - (i ? times[i - 1] : 0) < sectors[i] - 0.004 ? 'quick' : '')
      row.append(el('span', '', home && i === times.length - 1 ? 'Finish' : 'Gate ' + (i + 1)), el('b', '', raceTime(t)), el('em', d === null ? '' : lead(d), d === null ? '' : split(d)))
      box.append(row)
    })
    return box
  }
  // A cup on a foot. metal: gold, silver or bronze, or nothing for the place where one could stand.
  function trophy(metal = '', title = '') {
    const box = svg('svg', { viewBox: '0 0 48 56', class: 'rc-trophy ' + (metal || 'none'), role: 'img', 'aria-label': title || (metal ? 'A ' + metal + ' cup' : 'No cup yet') })
    box.append(
      svg('path', { class: 'ear', d: 'M12 9H5c0 8 3 13 9 14M36 9h7c0 8-3 13-9 14' }), svg('path', { class: 'bowl', d: 'M11 4h26v12c0 9-5 16-13 16s-13-7-13-16z' }),
      svg('path', { class: 'shine', d: 'M15 8h4v9c0 4 1 7 3 9-5-2-7-6-7-11z' }), svg('path', { class: 'foot', d: 'M21 31h6v9h6v4H15v-4h6zM12 46h24v6H12z' }),
    )
    return box
  }
  // The standings of a cup: cups.js table(), a column for every round. rounds: how many there are; fresh: the round
  // just raced, whose points stand out.
  function cupTable(rows, rounds, { fresh = null } = {}) {
    const box = el('div', 'rc-cup')
    box.style.setProperty('--rounds', String(rounds))
    const head = el('div', 'head')
    head.append(el('span', '', ''), el('span', 'who', 'Driver'), ...Array.from({ length: rounds }, (_, i) => el('span', 'num', String(i + 1))), el('b', '', 'Points'))
    box.append(head)
    for (const r of rows) {
      const row = el('div', r.you ? 'you' : ''), who = el('span', 'who')
      who.append(el('strong', '', r.name), el('small', '', [r.crew, carName(r.vehicle)].filter(Boolean).join('  ·  ')))
      const cells = Array.from({ length: rounds }, (_, i) => {
        const p = r.per[i], c = el('span', 'num' + (i === fresh ? ' fresh' : '') + (p?.out ? ' gone' : ''), p ? (p.out ? 'out' : String(p.points)) : '–')
        if (p) c.title = p.out ? 'Did not finish' : [nth(p.place), p.fast && 'quickest on the most stretches', p.clean && 'a clean run'].filter(Boolean).join(', ')
        return c
      })
      row.append(el('span', 'place', String(r.place)), who, ...cells, el('b', '', String(r.points)))
      box.append(row)
    }
    return box
  }
  // What came to how much: [[label, amount or words]] and the sum under it.
  function sums(lines, total) {
    const box = el('div', 'rc-sums')
    for (const [label, n] of lines) { const row = el('div'); row.append(el('span', '', label), el('b', '', typeof n === 'number' ? money(n) : n)); box.append(row) }
    const all = el('div', 'total')
    all.append(el('span', '', 'Paid'), el('b', '', money(total)))
    box.append(all)
    return box
  }
  return { svg, course, outline, medal, medals, how, wallList, standings, splits, sums, trophy, cupTable, nth }
}
