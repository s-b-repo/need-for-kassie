// The pages of the business (empireLife.js): the office on F4, the panel at a front, the row on the job board and the page
// in the Papers. What needs his own hands is done at the front (buy, build, hire); the office sends people and washes.
import { LOADS, SNAGS, TRAITS, RUNNER, COLLECT, WASH, BOND, nameOf } from './empireStreet.js'
import { EVENTS } from './empire.js'
import { metres } from './jobkit.js'

const { round, ceil, min, max, floor } = Math
const ROLE = { guard: ['Guard', 'Holds the door in a raid'], driver: ['Driver', 'More takings and supplies'], accountant: ['Accountant', 'A faster and cheaper wash'] }
// What each front does for him, in his words (empire.js perk).
const GIVES = { plates: 'Stars go sooner', spaza: 'More from every supply run', chopshop: 'Cheaper repairs', tavern: 'A faster wash', towfleet: 'Smaller fines and bribes', vault: 'A much faster and cheaper wash' }
const WHY = { 'insufficient-funds': 'You do not have enough cash', 'max-staff': 'There is no room for more', 'nothing-to-wash': 'There is nothing to wash', 'wash-full': 'The wash is full', 'nothing-to-collect': 'The tills are empty', 'not-owned': 'That is not yours yet', 'insufficient-vault': 'The vault is empty', 'invalid-amount': 'The vault is empty' }
const why = (r) => WHY[r.reason] ?? 'That did not work'
const pc = (x) => (round(x * 1000) / 10).toLocaleString('en-ZA') + '%'
const mins = (s) => (s < 90 ? ceil(s) + ' s' : ceil(s / 60) + ' min')

export function createEmpirePages(h, road) {
  const { empire, el, button, chip, tags, money, panel, say } = h
  let tab = 'fronts', at = null
  const spend = (kind) => (n, label) => h.charge(n, label, kind)

  const bar = (share, cls = '') => { const b = el('div', 'go-bar ' + cls), i = el('i'); i.style.width = round(100 * min(1, max(0, share))) + '%'; b.append(i); return b }
  const line = (name, value, small = '') => { const r = el('div', 'rw-line'); r.append(el('span', '', name), el('b', '', value)); if (small) r.append(el('small', '', small)); return r }
  const act = (label, fn, { main = false, off = '' } = {}) => { const b = button(off || label, fn, main ? 'rw-main em-go' : 'em-go'); b.disabled = !!off; return b }
  const stand = (f) => (f.raid ? 'Raid: ' + (f.raid.attacker === 'KSS' ? 'KSS' : f.raid.attackerName) : f.boostLeft > 0 ? 'Double takings for ' + mins(f.boostLeft) : f.till >= f.holds * 0.98 ? 'The till is full' : 'Open')

  function show(title, body, menu) {
    panel(title, body)
    h.$('panel').dataset.menu = 'empire'
    h.$('panel').dataset.page = menu
  }

  // ---- the office ------------------------------------------------------------------------------------------------------
  function card(f) {
    const c = el('div', 'rw-group em-card' + (f.raid ? ' raid' : f.owned ? '' : ' sale')), d = road.far(f.id), way = f.suburb + '  ·  ' + metres(d)
    const go = () => road.guide(f.id)
    if (!f.owned) {
      c.append(el('h3', '', f.name), el('p', '', way + '  ·  for sale'), line('Price', money(f.cost)), line('Takings', money(f.baseIncome) + ' a minute', GIVES[f.id]), act('Go and see it', go))
      return c
    }
    c.append(el('h3', '', f.name), el('p', '', way + '  ·  level ' + f.tier + '  ·  ' + stand(f)), line('In the till', money(f.till), money(f.incomePerMin) + ' a minute, holds ' + money(f.holds)), bar(f.till / f.holds))
    if (f.raid) {
      const p = road.bribe(f.id)
      c.append(act('Drive there and stop it  ·  ' + mins(f.raid.left), () => { h.closePanel(); road.defend(f.id) }, { main: true }), act('Pay them ' + money(p), () => { road.pay(f.id); office() }))
      return c
    }
    c.append(act('Go there', go), act('Supply run', () => road.supply(f.id), { off: road.supplyStop(f.id) }))
    return c
  }
  function office(page) {
    if (typeof page === 'string') tab = page
    const snap = road.fresh(), tabs = el('div', 'rw-tabs')
    for (const [id, label] of [['fronts', 'Fronts'], ['money', 'Money'], ['people', 'People'], ['ach', 'Milestones']]) {
      const b = button(label, () => { tab = id; office() }, tab === id ? 'rw-tab active' : 'rw-tab')
      b.setAttribute('aria-pressed', String(tab === id))
      tabs.append(b)
    }
    show('Your business', [chips(snap), tabs, ...({ fronts, money: cash, people, ach: milestones })[tab](snap), button('Back', h.closePanel, 'rw-main')], 'office')
  }
  function chips(snap) {
    const s = el('div', 'rw-status')
    s.append(chip('They call you', snap.rank), chip('In the tills', money(snap.wash.till)), chip('In the vault', money(snap.vault)), chip('Takings', money(snap.incomePerMin) + ' / min'), chip('Raid risk', round(snap.risk) + '%'))
    return s
  }
  function fronts(snap) {
    const box = el('div', 'rw-settings em-cards'), list = [...snap.fronts].sort((a, b) => !!b.raid - !!a.raid || b.owned - a.owned || a.cost - b.cost)
    box.append(...list.map(card))
    return [el('p', '', snap.ownedCount ? 'Stop at a front for three seconds and its till is yours, with no cut for anybody. Buying, building and hiring is done there too.' : 'A front is a business with a till and a back door. Drive to one, look at it, and buy it from the man with the clipboard. The first costs ' + money(25000) + '.'), box]
  }
  // hot: motorcade money (money.js), which goes through the same machine as the tills.
  const hotFrom = (n) => h.book.wash(n, { fee: 0, day: Infinity }).gross
  function cash(snap) {
    const w = snap.wash, hot = h.book.hot, box = el('div', 'rw-settings'), left = el('div', 'rw-group'), right = el('div', 'rw-group')
    const after = (r, text) => { say(r.ok ? text(r) : why(r), 4); if (r.ok) road.milestones(r.events); office() }
    if (!snap.ownedCount) return [el('p', '', 'Without a front there is nothing here. The cousin with the car washes helps with hot money until then: Papers, Money.')]
    left.append(el('h3', '', 'The wash'), el('p', '', 'Takes notes nobody should look at, and gives back a little less that anybody may. Every front makes it faster.'),
      line('Turning now', money(w.n), w.n ? 'Done in ' + mins(w.left) : 'Empty: room for ' + money(w.room)), bar(w.of ? 1 - w.n / w.of : 0, 'mint'),
      line('Speed', money(w.rate) + ' / min', 'Holds ' + money(w.holds)), line('It keeps', pc(w.fee), 'Accountants bring that down'))
    if (hot) left.append(line('Hot money', money(hot), 'From the motorcades'))
    if (hot) left.append(act('Wash hot money  ·  ' + money(min(hot, w.room)), () => after(empire.wash(Infinity, (n) => hotFrom(min(n, h.book.hot))), (r) => money(r.gross) + ' in the wash'), { main: true, off: w.room < 1 ? 'The wash is full' : '' }))
    left.append(act('Wash the tills  ·  ' + money(min(w.till, w.room)), () => after(empire.wash(), (r) => money(r.gross) + ' in the wash'), { main: !hot, off: !w.till ? 'The tills are empty' : w.room < 1 ? 'The wash is full' : '' }))
    const quick = min(hot || w.till, w.express)
    left.append(act('At once, for ' + pc(w.expressFee) + '  ·  ' + money(quick), () => after(empire.express(quick, hot ? hotFrom : null), (r) => money(r.net) + ' clean, ' + money(r.fee) + ' for the hurry'), { off: w.expressRest > 0 ? 'The quick way rests for ' + mins(w.expressRest) : quick ? '' : 'Nothing to wash' }))
    right.append(el('h3', '', 'The vault'), line('In the vault', money(snap.vault), 'Clean, and nobody can raid it'), act('Take it all  ·  ' + money(snap.vault), () => {
      const r = empire.withdraw('all', (n, label) => { h.pay(n, label, 'empire'); return true })
      if (r.ok) h.guild.progressGoal('cash', r.amount)
      else say(why(r), 3)
      office()
    }, { main: true, off: snap.vault < 1 ? 'The vault is empty' : '' }),
      el('h3', '', 'Send a runner'), el('p', '', 'He goes round all the tills for you and keeps a tenth. One time in ' + round(1 / RUNNER.odds) + ' somebody waits for him and he comes back with half. Driving there costs nothing.'),
      act('Send him  ·  ' + money(w.till), () => after(empire.runner('all', h.random), (r) => (r.robbed ? 'He was robbed. ' : '') + money(r.net) + ' in the vault'), { off: w.till ? '' : 'The tills are empty' }))
    box.append(left, right)
    const l = snap.ledger, two = el('div', 'rw-two'), a = el('div'), b = el('div'), p = snap.perks
    a.append(el('h3', 'rw-sec', 'Today'), line('Into the vault', money(l.earnings)), line('Washed', money(l.laundered)), line('Raids held and lost', l.raidsWon + ' and ' + l.raidsLost), line('Supply runs', String(l.suppliesRun)))
    b.append(el('h3', 'rw-sec', 'What it does for you'), line('Repairs', p.repairDiscount ? '-' + pc(p.repairDiscount) : 'nothing yet'), line('Fines and bribes', p.fineDiscount ? '-' + pc(p.fineDiscount) : 'nothing yet'), line('Stars go', '+' + pc(p.heatDecayBonus), 'faster'))
    for (const e of snap.activeEvents) b.append(line(EVENTS.find((x) => x.id === e.id).name, mins(e.left), e.subtitle))
    two.append(a, b)
    return [box, two]
  }
  function person(p, f, fire) {
    const t = TRAITS[p.trait], r = line(nameOf(p), ROLE[p.role][0], t.name + ': ' + t.does + (p.bond ? '  ·  ' + '♥'.repeat(min(BOND, p.bond)) : '') + (p.more ? '  ·  paid more' : ''))
    if (fire) { const b = button('Let go', () => { empire.dismiss(f.id, p.n); say(nameOf(p) + ' has left', 3); front(f.id) }, 'em-fire'); r.append(b) }
    return r
  }
  function people(snap) {
    const all = snap.fronts.filter((f) => f.owned), some = all.filter((f) => f.people.length)
    const out = [el('p', '', 'They are paid out of the till every twenty minutes of driving, next in ' + mins(snap.payday) + '. The wages stay in the till when you empty it. If it is short, they ask you, and then they go.')]
    if (!some.length) out.push(el('p', 'rw-none', all.length ? 'Nobody works for you yet. Somebody is at the door of every front of yours: go and talk to them.' : 'Nobody works for you yet.'))
    for (const f of some) out.push(el('h3', 'rw-sec', f.name + '  ·  wages ' + money(f.wagePerMin) + ' a minute'), ...f.people.map((p) => person(p, f, false)))
    return out
  }
  function milestones(snap) {
    const done = snap.achievements.filter((a) => a.unlocked).length
    return [el('p', '', done + ' of ' + snap.achievements.length + '. Each pays once, into the vault.' + (snap.nextRank ? ' ' + snap.nextRank.need + ' points more and they call you ' + snap.nextRank.title + '.' : '')),
      ...snap.achievements.map((a) => { const r = line(a.name, money(a.bonus), a.text); r.classList.toggle('open', a.unlocked); return r })]
  }

  // ---- at a front --------------------------------------------------------------------------------------------------------------
  function front(id) {
    at = id
    const snap = road.fresh(), f = snap.fronts.find((x) => x.id === id)
    const back = button('Back to the car', h.closePanel, 'rw-main')
    if (!f.owned) {
      const buy = button('Buy it  ·  ' + money(f.cost), () => {
        const r = empire.buy(id, spend('empire'))
        if (!r.ok) return say(why(r), 3)
        road.milestones(r.events)
        h.cue('job-won')
        h.cards.honour(f.name, 'It is yours')
        front(id)
        if (snap.ownedCount === 0) say('Its till fills while you drive. Come back, stop here, and it is yours. A supply run doubles it', 9, { level: 'story' })
      }, 'rw-main')
      buy.disabled = h.wallet.cash < f.cost
      return show(f.name, [el('p', '', 'A lock-up in ' + f.suburb + ' with a roller door, a till and the goodwill of the street. The man with the clipboard would like to go home.'),
        line('Price', money(f.cost), 'You have ' + money(h.wallet.cash)), line('It takes', money(f.baseIncome) + ' a minute', 'And doubles for ten minutes after every supply run you drive'), line('It gives you', GIVES[id]), line('It attracts', '●'.repeat(f.heat) + '○'.repeat(max(0, 4 - f.heat)), 'Raids: KSS, and the people who hold this suburb'),
        buy, button(buy.disabled ? 'Back to the car: ' + money(f.cost - h.wallet.cash) + ' short' : 'Not now', h.closePanel)], 'front')
    }
    const L = LOADS[id], stop = road.supplyStop(id), box = el('div', 'rw-settings'), left = el('div', 'rw-group'), right = el('div', 'rw-group'), s = el('div', 'rw-status')
    s.append(chip('Level', f.tier + ' of ' + f.maxTier), chip('In the till', money(f.till)), chip('Takings', money(f.incomePerMin) + ' / min'), chip('Wages', money(f.wagePerMin) + ' / min'), chip('Guards hold it', f.staff.guard ? round(f.odds * 100) + '%' : 'no guards'))
    left.append(el('h3', '', 'Supplies'), el('p', '', L.does + ': ' + L.n + ' ' + L.many + '. ' + SNAGS[L.snag] + '. Doubles the takings for ten minutes, and ' + money(f.supplyBonus) + ' on top.'),
      act('Drive a supply run', () => road.supply(id), { main: true, off: stop }))
    if (f.crewLeft !== null) left.append(line('Your drivers go in', mins(f.crewLeft), 'On their own, for ' + pc(0.6) + ' of it'))
    left.append(el('h3', '', 'The place'))
    if (f.nextUpgradeCost !== null) left.append(line('Level ' + (f.tier + 1), money(f.nextUpgradeCost), 'Two thirds more takings, a bigger till, a stronger door'), act('Build it up', () => { const r = empire.upgrade(id, spend('empire')); if (r.ok) road.milestones(r.events); say(r.ok ? f.name + ' is level ' + r.tier + ' now' : why(r), 3); front(id) }, { off: h.wallet.cash < f.nextUpgradeCost ? money(f.nextUpgradeCost - h.wallet.cash) + ' short' : '' }))
    else left.append(el('p', '', 'As big as it gets.'))
    right.append(el('h3', '', 'People'))
    if (f.people.length) right.append(...f.people.map((p) => person(p, f, true)))
    const here = empire.candidates(id)
    if (here.length) right.append(el('p', 'em-door', 'At the door, looking for work:'))
    for (const c of here) {
      const t = TRAITS[c.person.trait], b = act('', () => { const r = empire.hire(id, c.role, spend('people')); if (r.ok) road.milestones(r.events); say(r.ok ? nameOf(r.person) + ' starts today' : why(r), 3); front(id) })
      b.append(el('strong', '', nameOf(c.person) + ', ' + ROLE[c.role][0].toLowerCase()), el('small', '', ROLE[c.role][1] + '. ' + t.name + ': ' + t.does), tags([['pay', money(c.cost)], ['', 'then ' + pc(0.04) + ' of the takings']]))
      b.disabled = h.wallet.cash < c.cost
      right.append(b)
    }
    box.append(left, right)
    show(f.name, [el('p', '', f.suburb + '  ·  ' + stand(f) + '. ' + (f.till < 50 ? 'The till is empty.' : 'Stand still outside for ' + COLLECT.hold + ' seconds and the till is yours.')), s, box, button('The office', () => office(), 'em-go'), back], 'front')
  }

  // ---- elsewhere -------------------------------------------------------------------------------------------------------------------
  function board({ tags, button }) {
    const snap = road.fresh(), rows = []
    const row = (title, text, list, fn, off = false) => { const b = button('', fn); b.append(el('strong', '', title), el('small', '', text), tags(list)); b.disabled = off; rows.push(b) }
    for (const f of snap.fronts.filter((x) => x.owned)) {
      const L = LOADS[f.id], stop = road.supplyStop(f.id)
      if (f.raid) row('Raid at ' + f.name, (f.raid.attacker === 'KSS' ? 'KSS is' : f.raid.attackerName + ' are') + ' at the door. Drive there before it gives.', [['risk', mins(f.raid.left) + ' left'], ['', metres(road.far(f.id))]], () => { h.closePanel(); road.defend(f.id) })
      else if (!(f.boostLeft > 0)) row('Supplies for ' + f.name, L.does + '. ' + SNAGS[L.snag] + '.' + (stop ? ' ' + stop + '.' : ''), [['pay', money(f.supplyBonus) + ' and double takings'], ['', metres(road.far(f.id))]], () => road.supply(f.id), !!stop)
    }
    if (!snap.ownedCount) { const f = snap.fronts[0]; row('A front of your own', 'The lock-up in ' + f.suburb + ' is for sale: ' + money(f.baseIncome) + ' a minute while you drive about, and work you do for yourself. The sat-nav takes you there.', [['', money(f.cost)], ['', metres(road.far(f.id))]], () => road.guide(f.id)) }
    if (!rows.length) rows.push(el('p', '', 'Every front of yours has what it needs for now.'))
    return rows
  }
  function sheet() {
    const snap = road.fresh(), out = [chips(snap)]
    if (!snap.ownedCount) out.push(el('p', '', 'You own no front yet. Six lock-ups in Gauteng are for sale, grey diamonds on the map, from ' + money(25000) + '. One of them fills its till while you drive.'))
    for (const f of snap.fronts.filter((x) => x.owned)) out.push(line(f.name + '  ·  ' + f.suburb, money(f.till), stand(f) + '  ·  ' + money(f.incomePerMin) + ' a minute  ·  ' + f.people.length + ' of 9 people'))
    if (snap.wash.n) out.push(line('In the wash', money(snap.wash.n), 'Done in ' + mins(snap.wash.left)))
    out.push(act('Open the office  ·  F4', () => office()))
    return out
  }
  return { office, front, board, sheet, get at() { return at } }
}