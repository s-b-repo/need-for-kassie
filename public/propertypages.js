// The pages of a place of his own: the board at the gate before it is his, then the rooms: sleeping and dressing, the cars,
// the shelf and the safe, the trophies, a lock-up's four upgrades, the tenant. And the page Property in the Papers.
// It shows what property.js knows and presses the buttons of propertylife.js; it decides nothing itself.
import { HOMES, LOCKUPS, UPGRADES, CLOTHES, PROBLEMS, INVERTER, MISSED, RAID, NO_STASH, homeId, homeOf, sleepHours } from './property.js'
import { ITEMS } from './inventory.js'
import { createRewards, REWARDS } from './rewards.js'
import { parts as PARTS, vehicles, paints } from './model.js'
import { letterOf } from './bench.js'

const { min, max, round, floor, ceil } = Math

export function createPropertyPages(h, life) {
  const { el, button, money } = h, { rules } = life
  let room = 'home', hour = 6
  const minutes = (s) => { const m = max(1, ceil(s / 60)); return m >= 60 ? floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min' }
  const hoursText = (n) => (n >= 1 ? ceil(n) + ' h' : ceil(n * 60) + ' min') // hours of the game
  const line = (label, value, small = '', cls = '') => { const r = el('div', 'rw-line ' + cls); r.append(el('span', '', label), el('b', '', value)); if (small) r.append(el('small', '', small)); return r }
  const sec = (text) => el('h3', 'rw-sec', text)
  const note = (text, cls = 'rw-none') => el('p', cls, text)
  // A thing to buy or do: its name, a line about it, and the price on the right.
  function card(title, text, right, fn, { off = false, on = false } = {}) {
    const b = button('', fn, 'pr-card' + (on ? ' on' : ''))
    b.disabled = off
    b.append(el('strong', '', title), el('b', '', right), el('small', '', text))
    return b
  }
  const grid = (...rows) => { const d = el('div', rows.length === 4 ? 'pr-cards four' : 'pr-cards'); d.append(...rows); return d }
  const chips = (...list) => { const d = el('div', 'rw-status'); d.append(...list.map(([a, b]) => h.chip(a, b))); return d }
  const leave = (...more) => { const d = el('div', 'rw-actions'); d.append(...more, button('Drive on', h.closePanel)); return d }

  function open(id, to = null) {
    if (to) room = to
    const at = h.$('panel').scrollTop, same = h.board === 'property'
    h.panel(life.title(id), !rules.has(id) ? sale(id) : rules.isLock(id) ? lockup(id) : rules.tenant(id) ? tenant(id) : home(id))
    h.board = 'property'
    if (same) h.$('panel').scrollTop = at
  }
  const again = (id) => () => open(id)

  // ---- for sale ------------------------------------------------------------------------------------------------
  function buy(id) {
    const r = rules.buy(id, life.wallet)
    if (!r.ok) return h.say(r.reason === 'cash' ? 'Need ' + money(r.price) + ' for that' : 'It is yours already', 3)
    life.bought(id)
    room = rules.isLock(id) ? 'lock' : 'home'
    open(id)
  }
  function sale(id) {
    const price = rules.priceOf(id), short = price - h.wallet.cash, q = rules.isHome(id) ? homeOf(id.slice(5)) : null
    const go = button(short > 0 ? money(short) + ' short' : 'Buy it  ·  ' + money(price), () => buy(id), 'rw-main')
    go.disabled = short > 0
    const out = q
      ? [note(q.text, ''), chips(['Price', money(price)], ['Garage', q.cars + ' cars'], ['Shelves', q.slots + ' slots'], ['Safe', money(q.safe)]),
        line('Rates', money(q.rates) + ' a day', 'A day is an hour of play. Three missed bills and the lights are cut; the house is never taken'),
        line('Let to somebody', 'about ' + money(q.rent) + ' a day', 'Less the agent’s five in a hundred, and what tenants think of'),
        line('A night here', '30 % off the damage', 'Once a day, and whatever you drank is gone')]
      : [note('A roller door, four walls and nobody who asks. Behind a door of your own KSS has to see you turn in to know where you went.', ''), chips(['Price', money(price)], ['Shelf', '10 slots'], ['Upgrades', 'four']),
        ...Object.entries(UPGRADES).map(([u, x]) => line(x.name, money(rules.priceOf(id, u)), x.text)),
        note('What lies in a lock-up stays there. Goods in the boot go back to their owners when you leave free roam.')]
    return [...out, leave(go)]
  }

  function tabs(id, list) {
    const row = el('div', 'rw-tabs')
    if (!list.some(([k]) => k === room)) room = list[0][0]
    for (const [k, text] of list) { const b = button(text, () => open(id, k), room === k ? 'rw-tab active' : 'rw-tab'); b.setAttribute('aria-pressed', String(room === k)); row.append(b) }
    return row
  }

  // ---- the bed: to a chosen hour --------------------------------------------------------------------------------
  const clock = (n) => String(n).padStart(2, '0') + ':00'
  function bed(id) {
    const box = el('div', 'pr-bed'), range = el('input'), says = el('strong'), go = button('', () => life.sleep(id, hour), 'rw-main')
    Object.assign(range, { type: 'range', min: 0, max: 23, step: 1, value: hour })
    range.setAttribute('aria-label', 'Wake up at')
    const show = () => { says.textContent = clock(hour); range.setAttribute('aria-valuetext', clock(hour)); go.textContent = 'Sleep  ·  ' + ceil(sleepHours(h.hour, hour)) + ' h' }
    range.oninput = () => { hour = +range.value; show() }
    range.onkeydown = range.onkeyup = (e) => { if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation() }
    show()
    box.append(el('span', '', 'Wake up at'), says, range, go)
    return box
  }

  // ---- the shelf and the safe ------------------------------------------------------------------------------------
  const inv = () => h.nightOut?.inv
  function store(id) {
    const pack = inv(), out = [], used = rules.used(id), all = rules.slots(id), box = el('div', 'rw-two'), left = el('div'), right = el('div')
    const row = (item, n, text, fn, off, more) => { const r = el('div', 'pr-item'), b = button(text, fn); b.disabled = off; r.append(el('span', '', ITEMS[item].short), el('small', '', n + ' × ' + ITEMS[item].size + (ITEMS[item].size === 1 ? ' slot' : ' slots')), b); if (more) r.append(more); return r }
    const carried = pack?.list() ?? [], kept = rules.stash(id)
    const put = (item, n) => () => { if (NO_STASH.includes(item)) return h.say('That stays on you', 3); const free = floor((all - rules.used(id)) / ITEMS[item].size), k = pack.remove(item, min(n, free)), got = rules.put(id, item, k); if (got < k) pack.add(item, k - got, h.build.vehicle); if (!got) h.say('The shelf is full', 3); open(id) }
    const take = (item, n) => () => { const got = pack.add(item, n, h.build.vehicle); rules.take(id, item, got); if (!got) h.say('No room in the pockets or the boot', 3); open(id) }
    left.append(sec('On you'), ...(carried.length ? carried.map(({ id: item, n }) => row(item, n, NO_STASH.includes(item) ? 'Stays on you' : 'Put away', put(item, n), NO_STASH.includes(item) || used + ITEMS[item].size > all)) : [note('Pockets and boot are empty.')]))
    right.append(sec('Here'), ...(kept.length ? kept.map(({ id: item, n }) => row(item, n, 'Take', take(item, n), false)) : [note('Nothing but dust.')]))
    box.append(left, right)
    out.push(chips(['Shelves', used + ' of ' + all + ' slots'], ...(rules.safeRoom(id) ? [['In the safe', money(rules.safe(id))], ['Hot money on you', money(h.book.hot)]] : [])), box,
      note('What lies here stays. Goods in the boot do not: when you leave free roam they go back to whoever they belong to.', ''))
    if (rules.safeRoom(id)) {
      const can = min(h.book.hot, rules.safeRoom(id) - rules.safe(id)), a = button(can > 0 ? 'Lock away ' + money(can) : 'No hot money to lock away', () => { const k = life.bank(id, can); if (k) h.say(money(k) + ' behind the door', 3); open(id) }), b = button(rules.safe(id) ? 'Take out ' + money(rules.safe(id)) : 'The safe is empty', () => { const k = life.draw(id, rules.safe(id)); if (k) h.say(money(k) + ' of hot money on you', 3); open(id) }), acts = el('div', 'rw-actions')
      a.disabled = !(can > 0); b.disabled = !rules.safe(id)
      acts.append(a, b)
      out.push(sec('The safe'), note('Up to ' + money(rules.safeRoom(id)) + ' of hot money. When KSS has you they keep a tenth of what you carry. They never see what is in here' + (rules.isLock(id) ? ', unless they raid the place.' : '.'), ''), acts)
    } else if (rules.isLock(id)) out.push(note('With a stash there is a safe for hot money as well.'))
    return out
  }

  // ---- home --------------------------------------------------------------------------------------------------------
  function home(id) {
    const q = homeOf(id.slice(5)), mine = rules.home === id, bill = rules.bill, out = [tabs(id, [['home', 'Inside'], ['cars', 'Garage'], ['store', 'Shelves and safe'], ['trophies', 'Trophies']])]
    if (room === 'cars') return [...out, ...cars(id), leave()]
    if (room === 'store') return [...out, ...store(id), leave()]
    if (room === 'trophies') return [...out, ...trophies(), leave()]
    out.push(note(q.text, ''), bed(id))
    if (mine) {
      out.push(sec('What to put on'), grid(...CLOTHES.map((c) => card(c.name, c.id === 'own' ? c.text : c.does + '. ' + c.text, rules.wears.id === c.id ? 'On' : '', () => { rules.dress(c.id); open(id) }, { on: rules.wears.id === c.id }))))
    }
    out.push(sec('The house'))
    if (rules.fitted(id, 'inverter')) out.push(line('Inverter', 'In the wall', 'When the street goes dark, this window does not. The neighbours know where to go', 'open'))
    else out.push(grid(card('Inverter', 'Your windows stay lit when the street goes dark. Somebody will knock.', money(INVERTER), () => { const r = rules.fit(id, 'inverter', life.wallet); if (r.ok) { h.cue('repair'); life.changed() } else h.say('Need ' + money(INVERTER) + ' for that', 3); open(id) }, { off: h.wallet.cash < INVERTER })))
    out.push(line('Rates for everything you own', money(bill.day) + ' a day', bill.owed ? money(bill.owed) + ' is owed' + (rules.cut ? '. The lights are cut' : ', and the lights are cut after ' + MISSED + ' missed bills') : 'By debit order, next in ' + minutes(bill.in) + ' of play', bill.owed ? 'order' : ''))
    const acts = []
    if (bill.owed) acts.push(settle(again(id)))
    if (!mine) {
      acts.push(button('Live here', () => { rules.live(id); life.changed(); h.say('Home is ' + life.title(id) + ' now', 3); open(id) }))
      const why = rules.mayLet(id)
      out.push(sec('Let it'), ...(why ? [note(why + '.')] : [grid(...rules.tenants(id).map((t, i) => card(t.name, t.does[0].toUpperCase() + t.does.slice(1) + '  ·  ' + (t.care > 0.8 ? 'never a word of trouble' : t.care > 0.55 ? 'a call now and then' : 'the neighbours have met them before'), money(t.rent) + ' a day', () => { if (rules.let(id, i)) { h.deeds.add('let'); life.changed(); h.say(t.name + ' has the keys', 4) } open(id) }))), note('Rent comes once a day, an hour of play, less five in a hundred for the agent. Nobody pays while the game is closed.')]))
    } else if (rules.homes.length > 1) out.push(note('This is where you live. Your other homes can be let.'))
    return [...out, leave(...acts)]
  }
  function settle(then) {
    const owed = rules.bill.owed, b = button('Pay the rates  ·  ' + money(owed), () => { if (!h.charge(owed, 'Rates', 'property')) return h.say('Need ' + money(owed) + ' for that', 3); rules.settle(true); life.changed(); h.say('Paid. The lights stay on', 3); then() })
    b.disabled = h.wallet.cash < owed
    return b
  }
  function cars(id) {
    const { here, away } = life.garage(id), q = homeOf(id.slice(5)), live = rules.home === id
    return [
      chips(['In the yard', here.length + ' of ' + q.cars]),
      grid(...here.map((c) => { const on = c.vehicle === h.build.vehicle, paint = PARTS.paint[c.paint] ?? paints[c.paint]; return card(vehicles[c.vehicle].name, 'Class ' + letterOf(c) + (paint?.name ? '  ·  ' + paint.name.toLowerCase() : ''), on ? 'Outside, warm' : 'Take it', () => life.take(c.vehicle), { off: on || !live, on }) })),
      note(!live ? 'You do not live here, so nothing of yours stands here.' : here.length < 2 ? 'One car, one space. Another from the dealer would stand here as well.' : 'The car you came in stays here as it is, with its knocks.' + (away ? ' ' + (away === 1 ? 'One more is' : away + ' more are') + ' at the garage in town: this yard is full.' : ''), ''),
    ]
  }
  function trophies() {
    const s = h.features.get('goals')?.player?.() ?? {}, won = new Set(createRewards(h.storage).won), out = []
    for (const r of REWARDS) out.push([r.name, won.has(r.vehicle) ? 'The keys in a frame. ' + r.how : r.how, won.has(r.vehicle), 'key'])
    out.push(['Cups', s.trophies ? s.trophies + ' of ' + s.trophiesOf + ' on the shelf, dusted' : 'A clean shelf. Third place is enough to change that', s.trophies > 0, 'cup'],
      ['The Street Ladder', s.climbed ? 'Place ' + s.ladder + ', and a photograph of everybody you passed' : 'Nobody passed yet', s.climbed > 0, 'step'],
      ['Gold medals', s.golds ? s.golds + ' in a sock drawer' : 'Every course has one', s.golds > 0, 'medal'],
      ['The strip', s.strip ? 'Beaten there: ' + s.strip + ' of ' + s.stripOf : 'A nail in the wall, for the first time slip', s.strip > 0, 'slip'],
      ['The rank', s.taxiPeople ? s.taxiPeople + ' people carried. One of them knitted this' : 'An empty picture hook', s.taxiPeople > 0, 'taxi'])
    const have = out.filter(([, , on]) => on).length, box = el('div', 'pr-shelf')
    for (const [name, text, on, kind] of out) { const d = el('div', on ? 'on ' + kind : kind); d.append(el('u'), el('strong', '', name), el('small', '', text)); box.append(d) }
    return [chips(['On the wall', have + ' of ' + out.length]), box]
  }

  // ---- a tenant ------------------------------------------------------------------------------------------------------
  function tenant(id) {
    const t = rules.tenant(id), out = [chips(['Rent', money(t.rent) + ' a day'], ['Here for', t.days + (t.days === 1 ? ' day' : ' days')], ['Mood', t.mood > 70 ? 'Happy' : t.mood > 45 ? 'Fine' : 'Looking elsewhere']), note(t.name + ', ' + t.does + '.', '')]
    if (t.problem) out.push(sec('What is wrong'), note('“' + PROBLEMS[t.problem].text + '”', ''), grid(...PROBLEMS[t.problem].options.map((o, i) => card(o.label, o.mood > 0 ? 'They will like that' : 'They will not like that', rules.costOf(id, i) ? money(rules.costOf(id, i)) : 'Free', () => { if (life.answer(id, i)) open(id) }))))
    if (t.owes) out.push(line('Still to come', money(t.owes), 'With the next rent'))
    out.push(line('Next rent', 'in ' + minutes(rules.bill.in), 'Of play'))
    return [...out, leave(button('Ask for the keys back', () => { rules.evict(id); life.changed(); h.say(t.name + ' is packing. Not happily', 4); open(id) }))]
  }

  // ---- a lock-up -----------------------------------------------------------------------------------------------------
  function lockup(id) {
    const hot = rules.hot(id), raid = rules.raid(id), out = [tabs(id, [['lock', 'The lock-up'], ['store', 'Shelf and safe'], ['booth', 'Paint and plates']])]
    if (raid) out.push(line('They come in', hoursText(raid), 'About ' + minutes(raid * 150) + ' of play. What is not here they cannot take; of the rest they take half', 'order'))
    if (room === 'store') return [...out, ...store(id), leave()]
    if (room === 'booth') return [...out, ...booth(id), leave()]
    out.push(line('KSS', hot > 0 ? 'Hot for ' + hoursText(hot) : 'They do not know it', rules.finds(id) ? 'Found ' + rules.finds(id) + ' of ' + RAID.finds + ' times. The third time they raid it; one is forgotten in a week' : 'Only somebody who follows you here can tell them', hot > 0 ? 'order' : 'open'), bed(id), sec('Built in'))
    out.push(grid(...Object.entries(UPGRADES).map(([u, x]) => { const have = rules.fitted(id, u), price = rules.priceOf(id, u); return card(x.name, x.text, have ? 'Built' : money(price), () => { const r = rules.fit(id, u, life.wallet); if (r.ok) { h.cue('repair'); h.showCallout(x.name, 'Built in  ·  ' + life.title(id), 'mint', 2.5); life.changed() } else h.say('Need ' + money(price) + ' for that', 3); open(id) }, { off: have || h.wallet.cash < price, on: have }) })))
    return [...out, leave()]
  }
  function booth(id) {
    if (!rules.fitted(id, 'booth')) return [note('There is a drain in the floor and good light. With a paint booth any colour is free here, and new plates take a level off the docket.', ''), grid(card(UPGRADES.booth.name, UPGRADES.booth.text, money(rules.priceOf(id, 'booth')), () => { const r = rules.fit(id, 'booth', life.wallet); if (r.ok) h.cue('repair'); else h.say('Need ' + money(r.price) + ' for that', 3); open(id) }, { off: h.wallet.cash < rules.priceOf(id, 'booth') }))]
    const row = el('div', 'rw-swatches pr-paints'), d = h.docket, wait = rules.platesWait(), price = rules.platesPrice(d.level), least = max(0, d.marked ?? 0)
    paints.forEach((p, i) => {
      const b = button('', () => {
        if (h.chase.heat > 0 && h.chase.seen) return h.say('Not while they can see you', 3)
        h.build.paint = i
        h.shop.adopt(h.build)
        h.rebuildPlayerCar()
        h.cue('repair')
        open(id)
      }, i === (h.build.paint ?? 0) ? 'chosen' : '')
      b.style.background = typeof p.hex === 'string' ? p.hex : typeof p === 'string' ? p : '#' + (p.hex ?? p.colour ?? p.color ?? 0).toString(16).padStart(6, '0')
      b.disabled = !!h.borrowed || !h.crime.unlocked('paint', i)
      b.title = p.name ?? ''
      b.setAttribute('aria-label', p.name ?? 'Colour ' + (i + 1))
      row.append(b)
    })
    const why = d.level <= 0 ? 'The docket is clean' : d.level <= least ? 'A shooting is on it: plates do not help' : wait > 0 ? 'The press is hot. Again in ' + minutes(wait) : h.chase.heat > 0 ? 'Not with stars on you' : ''
    return [sec('A colour'), note('No charge. With stars on you they are looking for the old one.', ''), row, sec('New plates'),
      line('Docket', d.title, why || 'New plates and a new engine number: one level off', d.level > 0 ? 'full' : 'open'),
      grid(card('New plates', 'One level off the docket, once in an hour of play', why ? '' : money(price), () => { if (!h.charge(price, 'New plates', 'property')) return h.say('Need ' + money(price) + ' for that', 3); d.drop(); rules.plated(); h.deeds.add('new-plates'); h.cue('repair'); h.say('New plates. The docket: ' + d.title, 4); open(id) }, { off: !!why || h.wallet.cash < price }))]
  }

  // ---- in the Papers -----------------------------------------------------------------------------------------------------
  function papers() {
    const bill = rules.bill, out = [], own = rules.owned, d = (id) => (life.dist(life.plots.get(id)) / 1000).toFixed(1) + ' km'
    const go = (id) => () => { const f = life.front(life.plots.get(id)); h.setGps(life.title(id), f.x, f.z); h.closePanel() }
    const redraw = () => h.features.get('papers').open('Property')
    out.push(chips(['Homes', rules.homes.length], ['Lock-ups', rules.lockups.length], ['Worth', money(rules.worth)], ['Rates', bill.day ? money(bill.day) + ' a day' : 'None']))
    if (bill.owed) { const a = el('div', 'rw-actions'); a.append(settle(redraw)); out.push(note('The rates are ' + bill.missed + (bill.missed === 1 ? ' bill' : ' bills') + ' behind: ' + money(bill.owed) + '. ' + (rules.cut ? 'The lights are cut. The house stays yours.' : 'After three the lights are cut. The house stays yours.'), 'rw-owing'), a) }
    if (own.length) {
      out.push(sec('Yours'))
      const rows = own.map((id) => {
        const t = rules.tenant(id), hot = rules.hot(id), raid = rules.raid(id)
        return card(life.title(id), rules.isLock(id) ? (raid ? 'They come in ' + hoursText(raid) : hot > 0 ? 'Hot for ' + hoursText(hot) : 'Quiet') + '  ·  ' + rules.used(id) + ' of ' + rules.slots(id) + ' slots' : t ? t.name + '  ·  ' + money(t.rent) + ' a day' + (t.problem ? '  ·  wants an answer' : '') : rules.home === id ? 'You live here' : 'Empty', d(id), go(id), { on: rules.home === id })
      })
      out.push(grid(...rows))
      for (const id of own) {
        const t = rules.tenant(id)
        if (t?.problem) out.push(sec(t.name + ' wants an answer'), note('“' + PROBLEMS[t.problem].text + '”', ''), grid(...PROBLEMS[t.problem].options.map((o, i) => card(o.label, o.mood > 0 ? 'They will like that' : 'They will not like that', rules.costOf(id, i) ? money(rules.costOf(id, i)) : 'Free', () => { life.answer(id, i); redraw() }))))
      }
    } else out.push(note('Nothing yet. A lock-up keeps your goods when you leave free roam, and a home has a bed, a garage and a safe. Go and look: a press puts it on the sat-nav.', ''))
    const cash = h.wallet.cash, homes = HOMES.filter((q) => !rules.has(homeId(q))), locks = Object.keys(LOCKUPS).filter((id) => !rules.has(id)).sort((a, b) => LOCKUPS[a].price - LOCKUPS[b].price)
    const offer = (id, title) => { const b = card(title, d(id) + (rules.priceOf(id) <= cash ? '  ·  you can pay for it' : ''), money(rules.priceOf(id)), go(id)); b.classList.toggle('can', rules.priceOf(id) <= cash); return b }
    if (homes.length) out.push(sec('Homes for sale'), grid(...homes.map((q) => offer(homeId(q), q.name + ', ' + q.place))))
    if (locks.length) out.push(sec('Lock-ups for sale'), grid(...locks.map((id) => offer(id, life.spots.find((s) => s.id === id)?.place ?? id))))
    return out
  }
  return { open, papers }
}
