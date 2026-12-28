// The KSS stations in the open city: which ground he is on, what it does to him, the roadblock that stands there at night,
// the braai, the layer on the Tab map and the page in the Papers. The rules are in precincts.js.
//
//   life.here        the station whose ground he is on, or null      life.precincts   the rules
import { createPrecincts, stationsOf, TRAITS, WORDS, COOL, BRAAI } from './precincts.js'
import { createDoors } from './lawdoors.js'

const { PI, abs, max, min, hypot, sin, cos, floor, round } = Math
const BLUE = '#7fb2ff', AMBER = '#ffb14a', RED = '#ff7261'
const HEAT = ['#5a7ba8', '#d9b13c', AMBER, '#ff7a3c', RED]
// The night roadblock: from ten to four, seen from here, crossed at no more than this (m/s), gone from here.
export const BLOCK = { from: 22, to: 4, ahead: [260, 420], told: 230, slow: 9, gone: 900, rest: 240 }

export function createPrecinctLife(h) {
  if (h.mission || h.trial) return null
  const { el, button, money, car, chase, city, docket, calendar } = h, rows = h.hotspotRows ?? []
  const precincts = createPrecincts(h.storage, stationsOf(rows, h.suburbAt)), now = () => calendar.total
  const doors = createDoors(h, precincts.stations.map((s) => ({ id: s.id, name: s.name, x: s.x, z: s.z, board: 'station' })), { station: { name: 'KSS Station', line: 'Charge office  •  Take a number  •  Sit', foot: 'The pen is on a string', board: '#e8edf6', trim: '#12305e', ink: '#12305e' } })
  let here = null, fx = null, points = docket.points, second = 0, look = 0, chased = null
  const said = new Map() // when each was last named

  // ---- the standing roadblock ----------------------------------------------------------------------------------------
  let block = null, rest = 30, units = []
  function clear() { for (const u of units) u.remove(); units = []; block = null; rest = BLOCK.rest }
  function stand() {
    const far = BLOCK.ahead[0] + h.random() * (BLOCK.ahead[1] - BLOCK.ahead[0])
    const r = city.nearestRoad(car.x + sin(car.h) * far, car.z - cos(car.h) * far, 70, (e) => !e.dead && e.kind >= 2 && e.kind <= 5 && !e.lift && e.width >= 6 && e.len > 70 && !(e.flags & (h.F.bridge | h.F.tunnel | h.F.link | h.F.roundabout)))
    if (!r || r.s < 25 || r.e.len - r.s < 25 || precincts.at(r.x, r.z) !== here) { rest = 1.5; return }
    block = { x: r.x, z: r.z, h: r.h, half: r.e.width / 2, state: 'set', near: 999 }
    for (const side of [-1, 1]) {
      const off = block.half + 0.5, x = r.x + cos(r.h) * off * side + sin(r.h) * 7 * side, z = r.z + sin(r.h) * off * side - cos(r.h) * 7 * side
      units.push(h.actors.add({ id: 'precinct-' + side, name: 'KSS', vehicle: 5, build: { ...h.stock, vehicle: 5, paint: 7, glow: 0 }, x, z, h: r.h + side * 0.45, siren: true, colour: BLUE }))
    }
  }
  function watch(dt) {
    if (!block) {
      if ((rest = max(0, rest - dt)) || !fx?.roadblock || !h.quiet() || chase.heat > 0 || car.speed < 6 || !(h.hour >= BLOCK.from || h.hour < BLOCK.to)) return
      return stand()
    }
    const dx = car.x - block.x, dz = car.z - block.z, d = hypot(dx, dz), along = dx * sin(block.h) - dz * cos(block.h), was = block.along
    block.along = along
    if (d > BLOCK.gone || h.travelling || (chase.heat > 0 && d > 160)) return clear()
    if (block.state !== 'set' || chase.heat > 0) return
    if (!block.said && d < BLOCK.told) { block.said = true; h.say('Roadblock ahead. ' + here?.name + ' stands here every night. Under 30 km/h', 5, { key: 'block' }) }
    // Between the two cars: past the line, or standing on it.
    if (abs(dx * cos(block.h) + dz * sin(block.h)) > block.half + 3 || !(abs(along) < 6 || (was !== undefined && was * along < 0 && d < 40))) return
    block.state = 'done'
    if (car.speed > BLOCK.slow) { h.raiseChase(2, 5); h.filed('evaded-trap'); h.say('You drove through a KSS roadblock', 5, { level: 'alarm' }); return }
    h.deeds.add('roadblock-stopped')
    const r = h.nightOut?.search(0.35)
    if (!r?.text) h.say(TORCH[floor(h.random() * TORCH.length)], 5)
  }

  // ---- the station ---------------------------------------------------------------------------------------------------
  function atStation(p) {
    const s = precincts.get(p.id), n = round(precincts.attention(s.id)), t = TRAITS[s.trait]
    if (chase.heat > 0) return
    h.prompts.ask({ id: 'station', who: s.commander, colour: BLUE, seconds: 20,
      text: (n >= 50 ? 'You have some nerve, parking here.' : n >= 25 ? 'I know that car from somewhere.' : (h.hour < 12 ? 'Morning' : h.hour < 18 ? 'Afternoon' : 'Evening') + '. The queue starts at the fern.') + ' There is a braai for the station on Friday, and no meat.',
      options: [
        { label: precincts.ate(s.id, calendar.day) ? 'They have eaten today' : 'Pay for the meat', note: money(BRAAI), side: 'hustle', can: () => !precincts.ate(s.id, calendar.day) && h.wallet.cash >= BRAAI, fn: () => {
          if (!h.charge(BRAAI, 'Braai for ' + s.name, 'bribes')) return
          precincts.braai(s.id, calendar.day)
          h.deeds.add('station-braai')
          return n ? s.name + ' has other things to think about. Attention ' + n + ' to ' + round(precincts.attention(s.id)) : 'They did not even know you. Now they like you'
        } },
        (h.cases.inv.state.stage > 0) ? { label: 'Read the file on the seat', note: 'risky', side: 'chaos', fn: () => peek(s) }
          : { label: 'Ask how things stand', side: 'heart', fn: () => { h.say(s.name + '  ·  ' + t.name.toLowerCase() + '  ·  ' + WORDS[precincts.level(s.id)].toLowerCase(), 6) } },
        { label: 'Drive on', side: 'duty', fn: () => {} },
      ] })
  }

  // A file with his name on it, on the seat of a car with the window down.
  function peek(s) {
    h.cases.inv.glance()
    h.deeds.add('case-read')
    if (h.random() < 0.3) { h.raiseChase(2, 5); return 'You read all of it. So did the man behind you' }
    return s.name + ' should close its windows. The whole board: F10, Court, The case'
  }

  // ---- the ground ----------------------------------------------------------------------------------------------------
  function enter(s) {
    const n = precincts.level(s.id)
    if (n < 1 || clockLeft(s.id) || h.job?.racers) return
    said.set(s.id, h.now)
    h.say(s.name + ' is looking for you' + (n > 1 ? '  ·  ' + WORDS[n].toLowerCase() : ''), 5, { key: 'ground' })
  }
  const clockLeft = (id) => h.now - (said.get(id) ?? -1e9) < 600
  function apply() {
    fx = here ? precincts.effects(here.id) : null
    h.traps.often = fx?.traps ?? 1
    h.$('suburb').classList.toggle('hot', !!here && precincts.level(here.id) >= 2)
  }
  function tick() {
    precincts.tick(now())
    const s = precincts.at(car.x, car.z), gained = docket.points - points
    points = docket.points
    if (gained > 0 && s) {
      const up = precincts.earn(gained, car.x, car.z)
      if (up) {
        said.set(up.id, h.now)
        h.say(up.name + '  ·  ' + WORDS[precincts.level(up.id)].toLowerCase(), 6, { level: 'story' })
        if (!h.deeds.count('precinct-told')) { h.deeds.add('precinct-told'); h.schedule(() => h.say('Every station remembers for itself. It fades by the hour, and elsewhere they do not know you. F10, Court, Precincts', 8, { level: 'story' }), 7000) }
      }
    }
    if (s !== here) { here = s; if (s && !h.travelling) enter(s) }
    // Lazy ones turn round at the border of their ground: only for a small chase, and only once he is well over it.
    if (chase.heat >= 1) chased ??= here
    else chased = null
    if (chased && here && here !== chased && chase.heat < 4 && precincts.effects(chased.id).border && !h.job?.police) {
      h.say(chased.name + ' stops at the edge of its ground. It is a long way back for them', 5)
      chase.heat = 0.9
      chased = here
    }
    apply()
  }
  const cooled = (n, why) => {
    const was = here ? precincts.cool(here.id, n) : 0
    if (was) h.say(here.name + ' heard about ' + why + '. Attention −' + was, 4, { key: 'ground' })
  }

  // ---- the page and the map ------------------------------------------------------------------------------------------
  const line = (left, right, small, cls) => { const r = el('div', 'rw-line ' + cls); r.append(el('span', '', left), el('b', '', right), el('small', '', small)); return r }
  const row = (s) => {
    const n = precincts.attention(s.id), l = precincts.level(s.id), out = [line(s.name, round(n) + ' of 100', s.commander + '  ·  ' + TRAITS[s.trait].name.toLowerCase() + '. ' + TRAITS[s.trait].text + ' ' + (l || n < 1 ? WORDS[l] : 'They have heard of you') + '.', l > 2 ? 'fine order' : 'open')]
    const m = el('div', 'go-bar'), i = el('i')
    i.style.width = round(n) + '%'
    i.style.background = HEAT[l]
    m.append(i)
    out.push(m)
    return out
  }
  // The stations round him, near enough to read: the Tab map shows all of Gauteng and has no room for their names.
  function chart() {
    const c = el('canvas', 'rw-ground'), W = (c.width = 1240), H = (c.height = 600), g = c.getContext('2d'), k = W / 15000, X = (x) => W / 2 + (x - car.x) * k, Y = (z) => H / 2 + (z - car.z) * k
    c.setAttribute('role', 'img')
    c.setAttribute('aria-label', 'The stations round you, shaded by how much they want you')
    g.fillStyle = '#0a111b'
    g.fillRect(0, 0, W, H)
    const close = precincts.stations.filter((s) => abs(s.x - car.x) < 12000 && abs(s.z - car.z) < 9000)
    for (const s of close) {
      const p = precincts.cell(s.id), n = precincts.attention(s.id)
      g.beginPath()
      for (let i = 0; i < p.length; i += 2) g[i ? 'lineTo' : 'moveTo'](X(p[i]), Y(p[i + 1]))
      g.closePath()
      g.fillStyle = HEAT[precincts.level(s.id)]
      g.globalAlpha = n >= 1 ? 0.16 + n / 220 : 0
      g.fill()
      g.globalAlpha = 1
      g.lineWidth = 1.5
      g.strokeStyle = '#33465e'
      g.stroke()
    }
    g.globalAlpha = 0.7
    for (const [kind, , flat] of h.overview.roads) {
      if (kind > 2) continue
      g.beginPath()
      for (let i = 0; i < flat.length; i += 2) g[i ? 'lineTo' : 'moveTo'](X(flat[i]), Y(-flat[i + 1]))
      g.strokeStyle = ['#a8893a', '#8a6a45', '#5d6b7d'][kind]
      g.lineWidth = kind ? 1.6 : 3
      g.stroke()
    }
    g.globalAlpha = 1
    g.textAlign = 'center'
    g.lineWidth = 6
    g.strokeStyle = '#061020'
    const put = [[W / 2, H / 2 - 8]]
    for (const s of close.sort((a, b) => (b === here) - (a === here) || precincts.attention(b.id) - precincts.attention(a.id))) {
      const x = X(s.x), y = Y(s.z), n = precincts.attention(s.id)
      g.fillStyle = '#7fb2ff'
      g.fillRect(x - 5, y - 5, 10, 10)
      if (x < 60 || x > W - 60 || y < 20 || y > H - 40) continue
      const at = [26, -18].find((dy) => !put.some(([u, v]) => abs(u - x) < 180 && abs(v - (y + dy)) < 46))
      if (at === undefined) continue
      put.push([x, y + at])
      g.font = '700 22px Space, sans-serif'
      g.fillStyle = n >= 1 ? '#fff' : '#9fb0c4'
      const text = s.suburb + (n >= 1 ? '  ' + round(n) : '')
      g.strokeText(text, x, y + at)
      g.fillText(text, x, y + at)
    }
    g.fillStyle = '#40f5c8'
    g.beginPath()
    for (const [a, r] of [[0, 15], [2.5, 12], [PI, 5], [-2.5, 12]]) g.lineTo(W / 2 + sin(car.h + a) * r, H / 2 - cos(car.h + a) * r)
    g.fill()
    return c
  }
  function page() {
    const out = [], chips = el('div', 'rw-status'), hot = precincts.hot(), known = hot.filter((s) => s.attention >= 1)
    chips.append(h.chip('You are on the ground of', here?.name ?? 'Nobody'), h.chip('Stations that know you', known.length + ' of ' + precincts.stations.length))
    out.push(chips, chart())
    if (here) out.push(el('h3', 'rw-sec', 'Here'), ...row({ ...here }))
    const rest = known.filter((s) => s.id !== here?.id)
    if (rest.length) out.push(el('h3', 'rw-sec', 'The others'), ...rest.slice(0, 6).flatMap(row))
    if (rest.length > 6) out.push(el('p', '', 'And ' + (rest.length - 6) + ' more. The Tab map shows them all.'))
    out.push(el('h3', 'rw-sec', 'How it cools'), el('p', '', 'Four points go by themselves every hour of the game, two with a hunter. A street crime you stop takes ' + COOL.crime + ' off, a KSS job done well ' + COOL.job + ', and meat for the station braai ' + COOL.braai + ' for ' + money(BRAAI) + ', once a day at its door.'),
      el('p', '', 'What goes on your docket goes on the ground where you did it, and a quarter of it to the stations next door. From 25 there are more patrols, from 50 they read plates twice as fast, from 75 a roadblock stands there from ten at night to four, and from 90 a chase opens a star higher.'))
    if (here) out.push(button('Show me the way to ' + here.name, () => { const p = doors.get(here.id); h.setGps(here.name, p.x, p.z); h.closePanel() }))
    return out
  }

  return {
    precincts,
    get here() { return here },
    frame(dt) {
      if ((look += dt) >= 0.4) { doors.frame(); const p = h.quiet() ? doors.stood(look) : null; if (p) atStation(p); look = 0 }
      if ((second += dt) >= 1) { tick(); second = 0 }
      watch(dt)
    },
    heard(name) { if (name === 'crime-stopped') cooled(COOL.crime, 'the crime you stopped') },
    ended({ job, won }) { if (won && job.police) cooled(COOL.job, 'the job') },
    tune(what, value) {
      if (!fx) return
      if (what === 'patrols') return value * fx.patrols
      if (what === 'grace') return value * fx.grace
      if (what === 'block') return value * fx.block
      if (what === 'open') return fx.open ? min(5, value + fx.open) : value
      if (what === 'bribe') return value * fx.bribe
    },
    landed() { if (block) clear(); chased = null },
    marks() {
      const p = doors.nearest(), out = p ? [{ x: p.x, z: p.z, colour: '#3f7fd8', r: 3.4 }] : []
      if (block) out.push({ x: block.x, z: block.z, colour: AMBER, r: 4.5, map: false })
      return out
    },
    map(g, { X, Y }) {
      const hot = precincts.hot().filter((s) => s.attention >= 1), seen = here && !hot.some((s) => s.id === here.id) ? [...hot, { ...here, attention: 0 }] : hot
      for (const s of seen) {
        const c = precincts.cell(s.id), l = precincts.level(s.id)
        g.beginPath()
        for (let i = 0; i < c.length; i += 2) g[i ? 'lineTo' : 'moveTo'](X(c[i]), Y(-c[i + 1]))
        g.closePath()
        g.fillStyle = HEAT[l]
        g.globalAlpha = s.attention ? 0.12 + 0.3 * (s.attention / 100) : 0.05
        g.fill()
        g.globalAlpha = s.id === here?.id ? 1 : 0.55
        g.lineWidth = s.id === here?.id ? 2 : 1
        g.strokeStyle = HEAT[l]
        g.stroke()
      }
      g.globalAlpha = 1
      g.font = '700 13px Space, sans-serif'
      g.textAlign = 'center'
      g.lineWidth = 4
      g.strokeStyle = '#061020'
      const put = []
      for (const s of seen.filter((s) => s === hot[0] || s.id === here?.id).slice(0, 2)) {
        const x = X(s.x), y = Y(-s.z)
        if (put.some(([u, v]) => abs(u - x) < 110 && abs(v - y) < 30)) continue
        put.push([x, y])
        g.fillStyle = precincts.level(s.id) ? HEAT[precincts.level(s.id)] : '#c9d7e7'
        for (const [text, dy] of [[s.name, 0], [round(s.attention) + ' of 100', 14]]) { g.strokeText(text, x, y + dy); g.fillText(text, x, y + dy) }
      }
      g.textAlign = 'left'
    },
    menu: () => (here ? [{ group: 'status', rows: [h.chip(here.name, here.commander + '  ·  ' + round(precincts.attention(here.id)) + ' of 100')] }] : []),
    papers: () => [{ tab: 'Court', part: 'Precincts', at: 43, body: page }],
    save: () => precincts.save(),
    dispose() { clear(); doors.dispose(); h.traps.often = 1; h.$('suburb').classList.remove('hot') },
  }
}
const TORCH = ['A torch over the back seat, a torch in your face. “Drive nicely, driver”', 'He reads the disc, the tyres and your T-shirt. “Go”', '“Where from? Where to? Why?” He does not wait for the answers', 'They look in the boot and are sad about it. You may go']
