// Street trade on the road (trade.js): the counters at the networks' fronts, the stalls on the kerb, what the shops take
// over the counter, the risk on the way, and the texts about a rival's runner. The front of a network works once it has
// been found (networks.js). Key 4 beside one, as at any shop.
import { ITEMS } from './inventory.js'
import { COUNTERS, STALLS, SHOPS, CLEAN, FRESH, REST, LOOKS, TIP, BULK_MIN, BULK_BONUS, SHORTAGE_MULT, createTrade } from './trade.js'
import { metres } from './jobkit.js'

const { hypot, max, min, sin, cos, PI, floor, ceil } = Math
const NEAR = 20
const ARROW = { up: '▲', down: '▼', steady: '·' }

export function createTradeLife(h) {
  const { car, money, say, el, button, tags } = h
  const net = () => h.features.get('networks')
  const trade = createTrade(h.storage, { day: () => floor(+h.calendar.date / 864e5) || 0, played: () => h.played, standing: (id) => h.nets.standing(id),
    perk: (id) => (net()?.fence() ?? 0) + (id === 'cable' ? net()?.scale() ?? 0 : 0), cost: () => net()?.atCost?.() ?? false })
  const inv = () => h.nightOut?.inv
  let look = 0, here = null, stall = null, told = '', restored = false, wake = 0, loot = null, carry = 0, next = 120, cleanTill = 0, fed = 0, lastSpikeBucket = -1
  const overflow = {}
  // Preserve trade cargo that could not fit into the current car's boot so switching to a smaller car never wipes it.
  function mergedCargo() {
    const totals = new Map()
    for (const { id, n } of inv().cargo()) if (n > 0) totals.set(id, (totals.get(id) ?? 0) + n)
    for (const [id, n] of Object.entries(overflow)) if (n > 0) totals.set(id, (totals.get(id) ?? 0) + n)
    return [...totals.entries()].map(([id, n]) => ({ id, n: min(ITEMS[id]?.stack ?? n, n) }))
  }
  function keepBoot(force = false) {
    const list = mergedCargo(), was = trade.boot
    if (force || list.length !== Object.keys(was).length || list.some((c) => was[c.id] !== c.n)) trade.keep(list)
  }

  const fronts = () => h.nets.fronts.filter((f) => COUNTERS[f.network] && h.nets.known(f.id) && !h.nets.list.find((n) => n.id === f.network).fronts.find((x) => x.id === f.id).raided)
  const currentShortage = () => {
    const list = fronts().map((f) => ({ id: f.id, network: f.network, suburb: f.suburb, label: f.label, x: f.x, z: f.z, f }))
    const spike = trade.shortage(list)
    trade.setShortage(spike)
    return spike
  }
  const free = () => !h.job && !h.mission && !h.bust && !h.travelling && !h.netSquad && h.chase.heat <= 0
  const far = (p) => hypot(p.x - car.x, p.z - car.z)
  const cargo = () => (h.job ? [] : inv()?.cargo() ?? [])
  const name = (f) => COUNTERS[f.network].name + ' in ' + f.suburb

  // ---- a counter -------------------------------------------------------------------------------------------------------------
  function sell(id, place, n = 1) {
    const spike = currentShortage()
    const have = inv().count(id), qty = min(have, max(0, floor(n)))
    if (!qty) return { total: 0, bonus: 0, isBulk: false, qty: 0 }
    const q = trade.bulkQuote(id, place, qty, { shortage: spike })
    inv().remove(id, qty)
    for (let k = 0; k < qty; k++) trade.sold(id)
    h.pay(q.total, (q.isBulk ? 'Bulk sold: ' : 'Sold: ') + ITEMS[id].name, 'crews')
    h.deeds?.add('trade-flip', qty)
    if (q.isBulk) {
      h.deeds?.add('trade-bulk')
      h.showCallout?.('BULK BOOT ORDER!', `+30% smuggler bonus · ${money(q.total)}`, 'gold', 2.8)
    }
    keepBoot(true)
    return { ...q, qty }
  }
  const told_ = (id, place, spike) => {
    const isSpike = spike && spike.id === id && spike.place?.id === place.id
    return (isSpike ? `SHORTAGE SPIKE ${SHORTAGE_MULT}× (${ceil(spike.left / 60)}m left)! · ` : '') + 'today ' + ARROW[trade.trend(id)] + ' ' + { up: 'up', down: 'down', steady: 'steady' }[trade.trend(id)] + (trade.full(id) ? '. They have enough of these' : '')
  }
  function row(title, text, list, fn, off) { const b = button('', fn); b.append(el('strong', '', title), el('small', '', text), tags(list)); b.disabled = !!off; return b }
  function counter(f, word = '') {
    const spike = currentShortage()
    const c = COUNTERS[f.network], place = { id: f.id, network: f.network }, room = inv().space(h.build.vehicle), sells = el('div', 'rw-group'), buys = el('div', 'rw-group'), box = el('div', 'rw-settings')
    sells.append(el('h3', '', 'What they take'))
    for (const id of c.buys) {
      const n = inv().count(id), p = trade.price(id, place, { shortage: spike }), isSpike = spike && spike.id === id && spike.place?.id === place.id
      sells.append(row(ITEMS[id].name + (isSpike ? '  ·  1.55× SPIKE' : ''), told_(id, place, spike), [['pay', money(p) + ' each'], ['', n ? n + ' in the boot' : 'none in the boot']], () => {
        const res = sell(id, place, 1)
        counter(f, res.total ? money(res.total) + '. ' + ITEMS[id].short + ' gone.' : '')
      }, !n))
      if (n > 1) {
        const bq = trade.bulkQuote(id, place, n, { shortage: spike })
        sells.append(button(bq.isBulk ? `Bulk deliver all ${n} (+${Math.round(BULK_BONUS * 100)}% → ${money(bq.total)})` : `Sell all ${n} (${money(bq.total)})`, () => {
          const res = sell(id, place, n)
          counter(f, money(res.total) + (res.isBulk ? ` for the bulk boot (+${money(res.bonus)} smuggler bonus!).` : ' for the lot.'))
        }))
      }
    }
    const stock = trade.stock(place)
    buys.append(el('h3', '', stock.length ? 'What they have too much of' : 'They only buy'))
    if (!stock.length) buys.append(el('p', '', f.network === 'silk' ? 'Reach Trusted standing (30+) with Silk Purse to unlock wholesale parcel & brick supply.' : 'Bring what your runs, your contracts and other people\'s runners leave in the boot.'))
    for (const id of stock) {
      const p = trade.ask(id, place), best = trade.best(id, fronts().filter((x) => x.id !== f.id).map((x) => ({ id: x.id, network: x.network, f: x })), { shortage: spike }), fits = inv().fits(id, 1, h.build.vehicle) && inv().count(id) < ITEMS[id].stack
      buys.append(row(ITEMS[id].name, best ? 'Fetches ' + money(best.price) + ' at the ' + best.place.f.label : 'You have not found anybody who takes it. Drive past more fronts', [['risk', money(p)], ['', ITEMS[id].size + ' of ' + room.free + ' free']], () => {
        if (!h.charge(p, ITEMS[id].name, 'goods')) return counter(f, 'You do not have ' + money(p) + '.')
        if (!inv().add(id, 1, h.build.vehicle)) { h.pay(p, 'Taken back', 'crews'); return counter(f, 'No room.') }
        trade.bought(id); keepBoot(true); carry += p; loot ??= { x: car.x, z: car.z, t: 0, sure: false }
        const totalOf = inv().count(id)
        counter(f, 'In the boot.' + (totalOf >= BULK_MIN ? ` ${totalOf} units loaded — Bulk Boot +30% ready (higher KSS search stakes)!` : ' If KSS looks in there, it is ' + ITEMS[id].short.toLowerCase() + ' without papers.'))
      }, !fits || h.wallet.cash < p))
    }
    box.append(sells, buys)
    const spikeLine = spike ? `Live shortage: ${ITEMS[spike.id].name} paying ${SHORTAGE_MULT}× at ${spike.place.label || spike.place.suburb} (${ceil(spike.left / 60)}m left).` : ''
    h.panel(name(f), [el('p', '', word || c.says), ...(spikeLine ? [el('p', '', spikeLine)] : []), el('p', '', h.NET[f.network].name + '  ·  ' + h.nets.title(f.network) + '. Deliver 4+ of one cargo at once for +30% Bulk Boot bonus.'), box, button('Back to the car', h.closePanel, 'rw-main')])
    h.$('panel').dataset.menu = 'empire'
  }

  // ---- a stall ------------------------------------------------------------------------------------------------------------------
  function open(s, word = '') {
    const d = STALLS[s.kind], taxi = h.FLEET[h.build.vehicle]?.taxi ?? h.build.vehicle === 0
    const rows = d.rows.map((r) => {
      const price = r.item ? ITEMS[r.item].buy : taxi && r.taxi ? r.taxi : r.price
      return row(r.name, r.text ?? ITEMS[r.item].about, [['risk', money(price)]], () => {
        if (r.does === 'boost' && h.played < fed) return open(s, 'You have only just eaten. Give it a minute.')
        if (r.item && !inv().fits(r.item, 1, h.build.vehicle)) return open(s, 'No room for it.')
        if (!h.charge(price, r.name, r.item || r.does !== 'wash' ? 'food' : 'parts')) return open(s, 'You do not have ' + money(price) + '.')
        if (r.item) inv().add(r.item, 1, h.build.vehicle)
        if (r.does === 'wash') { h.mesh?.userData.dirt?.(0); cleanTill = h.played + CLEAN; h.cue('pitstop-wash') }
        if (r.does === 'boost') { car.tank = min(1, (car.tank ?? 0) + r.of); fed = h.played + REST }
        if (r.does === 'eat') inv().settle?.(r.of)
        if (r.does === 'cut') { trade.look = (trade.look + 1) % LOOKS.length; trade.save(); inv().start('disguise'); h.schedule(() => say('Sbu, in the mirror: who is this gentleman?', 4), 1200) }
        open(s, r.does === 'wash' ? 'Clean enough to be seen in.' : r.does === 'cut' ? 'He turns the chair. You look like your own cousin.' : r.item ? 'In the pocket.' : 'Lekker.')
      }, h.wallet.cash < price)
    })
    h.panel(d.name, [el('p', '', word || d.says), ...rows, button('Back to the car', h.closePanel, 'rw-main')])
  }

  // ---- a runner of a rival's -------------------------------------------------------------------------------------------------------
  function tip() {
    const box = h.features.get('empire')?.inbox
    if (!box || h.job || h.mission || h.guns.busy || h.docket.level < TIP.docket || h.online?.active) return false
    const list = h.nets.list.filter((n) => n.standing < 20), n = list[floor(h.random() * list.length)]
    if (!n) return false
    return box.put({ key: 'runner', from: 'Two-Hats', wait: 60, ok: free, text: 'A runner of ' + n.name + ' is on the road near you, and the boot is not empty. He shoots back. Shoot the tyres, or put your car across his nose. ' + (fronts().length ? 'Any fence takes what is in it.' : 'Find a front of a network that buys: drive past one.'),
      replies: [{ label: 'Where is he?', fn: () => h.guns.runner({ network: n.id, name: n.name, vehicle: h.NET[n.id].vehicle, take: (items) => {
        let got = 0, all = 0
        for (const { id, n: k } of items) { all += k; got += inv().add(id, k, h.build.vehicle) }
        keepBoot(true)
        h.netNews(h.nets.note('runner-hit', { network: n.id }))
        const id = items[0].id, best = trade.best(id, fronts().map((f) => ({ id: f.id, network: f.network, f })), { shortage: currentShortage() })
        say(ITEMS[id].name + ', ' + got + (got < all ? ' of ' + all + ': the boot is full' : '') + '  ·  ' + (best ? money(best.price) + ' each at the ' + best.place.f.label : 'find somebody who takes it'), 7)
      } }).then((r) => { if (r !== 'started') say('Two-Hats: "He turned off. Another time."', 4) }) }, { label: 'Not today.' }] })
  }

  function slow(dt) {
    if (!restored && inv()) {
      restored = true
      for (const [id, n] of Object.entries(trade.boot)) {
        const got = inv().add(id, n, h.build.vehicle)
        if (got < n) overflow[id] = n - got
      }
    }
    const quiet = free() && !h.racing()
    const spike = currentShortage()
    if (quiet && spike && spike.bucket !== lastSpikeBucket && fronts().length >= 2) {
      lastSpikeBucket = spike.bucket
      say(`Shortage whisper: ${ITEMS[spike.id].short} paying ${SHORTAGE_MULT}× at ${spike.place.suburb || spike.place.label} (15m)`, 5, { key: 'trade-spike' })
    }
    here = quiet ? fronts().map((f) => ({ f, d: far(f) })).filter((o) => o.d < NEAR).sort((a, b) => a.d - b.d)[0]?.f ?? null : null
    stall = quiet && !here ? h.traders.near?.(car.x, car.z, 9, Object.keys(STALLS)) ?? null : null
    const at = here?.id ?? (stall && stall.kind + stall.x)
    if (at && at !== told && car.speed < 2 && !h.features.get('empire')?.here) { told = at; say('4  ' + (here ? name(here) : STALLS[stall.kind].name), 3, { key: 'front' }) }
    if (!at) told = ''
    // A search takes what it finds: the next session does not bring it back.
    if (restored && !h.job && (wake -= dt) <= 0) {
      wake = 5
      keepBoot(false)
      if (!inv().cargo().length) { loot = null; carry = 0 }
    }
    // Goods bought at a back door are talked about: a patrol may want to look. Bulk loads raise the stakes.
    if (loot && !loot.sure && quiet && hypot(car.x - loot.x, car.z - loot.z) > 900) {
      loot.sure = true
      const hasBulk = inv().cargo().some((c) => c.n >= BULK_MIN)
      if (h.random() < min(0.6, carry / 60000 + 0.08 + (hasBulk ? 0.15 : 0))) {
        h.chase.raise(1, 1)
        say(hasBulk ? 'Bulk boot spotted leaving the yard! Patrol wants a search: lose them' : 'Somebody saw the boot go down. A patrol wants a look: lose it', 5, { level: 'alarm' })
      }
    }
    if (quiet && (next -= dt) <= 0) next = tip() ? TIP.every : 30
  }

  return {
    trade, fronts,
    shortage: currentShortage,
    get washed() { return h.played < cleanTill ? FRESH : 0 },
    get figure() { return LOOKS[trade.look % LOOKS.length] },
    frame(dt) { if ((look += dt) >= 0.25) { slow(look); look = 0 } },
    key(e) {
      if (e.code !== 'Digit4' || car.speed > 3 || h.features.get('empire')?.here || !(here || stall) || !free()) return false
      if (here) counter(here)
      else open(stall)
      return true
    },
    // The sell column of a shop (nightlife.js): [{ id, label, note, about, pick }].
    counter(kind, id, again) {
      const place = { id, shop: kind }
      return (SHOPS[kind]?.ids ?? []).filter((x) => inv().count(x)).map((x) => ({
        label: 'Sell: ' + ITEMS[x].name + '  ×' + inv().count(x), note: ARROW[trade.trend(x)] + ' ' + money(trade.price(x, place)), about: 'Today ' + money(trade.price(x, place)) + ', ' + { up: 'up', down: 'down', steady: 'steady' }[trade.trend(x)] + (trade.full(x) ? '. They have enough of these.' : '.'),
        pick() { const res = sell(x, place, 1); again(res.total ? 'Sold: ' + ITEMS[x].name + ', ' + money(res.total) + '.' : 'No.') },
      }))
    },
    // The man at the hatch.
    people() {
      return fronts().filter((f) => far(f) < 110).map((f) => {
        const r = h.city.nearestRoad(f.x, f.z, 30), way = r ? Math.atan2(r.x - f.x, -(r.z - f.z)) : 0, x = f.x - sin(way) * 0.6, z = f.z + cos(way) * 0.6
        return { key: 'fence:' + f.id, kind: 'cast', n: 1, x, z, cast: [{ role: 'fence', x, z, h: way, act: 1, figure: f.network === 'silk' ? 'man' : 'worker', top: 0x3c4654, legs: 0x20242c }] }
      })
    },
    map(g, { X, Y }) {
      const have = cargo(), spike = currentShortage()
      const list = fronts().map((f) => ({ id: f.id, network: f.network, f }))
      if (!have.length && !spike) return
      g.save()
      g.font = '700 12px Space, sans-serif'
      g.lineWidth = 4; g.strokeStyle = '#0a111b'; g.fillStyle = '#7dffb5'
      const at = new Map()
      for (const { id } of have) { const b = trade.best(id, list, { shortage: spike }); if (b) at.set(b.place.f, [...(at.get(b.place.f) ?? []), ITEMS[id].short + ' ' + money(b.price)]) }
      for (const [f, words] of at) { const x = X(f.x) + 9, y = Y(-f.z) - 9, text = words.join('  ·  '); g.strokeText(text, x, y); g.fillText(text, x, y) }
      if (spike?.place?.f) {
        g.fillStyle = '#ffd166'
        const sf = spike.place.f, sx = X(sf.x) + 9, sy = Y(-sf.z) + 14
        const txt = `1.55× ${ITEMS[spike.id].short}`
        g.strokeText(txt, sx, sy); g.fillText(txt, sx, sy)
      }
      g.restore()
    },
    papers: () => [{ tab: 'Trade', at: 52, body() {
      const spike = currentShortage()
      const list = fronts().map((f) => ({ id: f.id, network: f.network, f })), out = [], have = Object.fromEntries((inv()?.cargo() ?? []).map((c) => [c.id, c.n]))
      out.push(el('p', '', 'The networks\' fronts buy and sell at the back: drive past one to find it, stop beside it and press 4. Prices change with the day, shortage spikes pay 1.55× for 15 minutes, and delivering 4+ units in one boot adds a +30% Bulk Boot bonus.'))
      if (spike) {
        const sr = el('div', 'rw-line open')
        sr.append(el('span', '', `Shortage spike: ${ITEMS[spike.id].name}`), el('b', '', `${SHORTAGE_MULT}× · ${ceil(spike.left / 60)}m`), el('small', '', `${spike.place.label || spike.place.suburb}, ${metres(far(spike.place.f ?? spike.place))}`))
        out.push(sr, button('Sat-nav to shortage spike', () => { h.closePanel(); const p = spike.place.f ?? spike.place; h.setGps(p.label || p.suburb, p.x, p.z) }))
      }
      const ids = [...new Set(Object.values(COUNTERS).flatMap((c) => c.buys))].sort((a, b) => !!have[b] - !!have[a])
      for (const id of ids) {
        const b = trade.best(id, list, { shortage: spike }), r = el('div', 'rw-line')
        r.append(el('span', '', ITEMS[id].name + (have[id] ? '  ·  ' + have[id] + ' in the boot' + (have[id] >= BULK_MIN ? ' (Bulk +30%!)' : '') : '')), el('b', '', b ? money(b.price) + ' ' + ARROW[trade.trend(id)] : 'nobody yet'), el('small', '', b ? b.place.f.label + ', ' + metres(far(b.place.f)) + (trade.full(id) ? '. They have enough of these' : '') : 'You have found no front that takes it: ' + Object.entries(COUNTERS).filter(([, c]) => c.buys.includes(id)).map(([n]) => h.NET[n].name).join(' or ')))
        out.push(r)
        if (b && have[id]) out.push(button('Sat-nav there', () => { h.closePanel(); h.setGps(b.place.f.label, b.place.f.x, b.place.f.z) }))
      }
      return out
    } }],
    dispose() { if (restored && !h.job && inv()) keepBoot(true) },
  }
}