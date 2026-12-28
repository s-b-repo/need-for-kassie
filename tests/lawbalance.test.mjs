// Forty days of the game with the law as it is, for somebody who drives like most people and for somebody who does not care.
// What it earns him, how often he is chased and how those chases end are taken as given here; what the law makes of it is the game's
// own rules. Neither may go broke or be left with nothing to drive, and neither may be left alone.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCourt } from '../public/court.js'
import { createGantry, NO_LICENCE, TEST } from '../public/gantry.js'
import { createPrecincts, stationsOf, BRAAI } from '../public/precincts.js'
import { createInvestigation } from '../public/investigation.js'

const { floor } = Math
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const seeded = (n) => () => ((n = (n * 16807) % 2147483647) / 2147483647)
const PEOPLE = {
  // day: rand from work, chases (stars), how many of ten he is caught in, gantries passed and flown past, points a day, pays promptly
  ordinary: { work: [5000, 11000], chases: [0, 2], stars: [1, 4], caught: 0.3, gantries: 3, dodge: 0.1, points: 0.5, lawyer: true, turnsUp: 0.95, pays: 1, sits: 0.2 },
  wild: { work: [7000, 16000], chases: [2, 5], stars: [2, 8], caught: 0.4, gantries: 4, dodge: 0.7, points: 2, lawyer: false, turnsUp: 0.6, pays: 0.3, sits: 0.6 },
}
function live(kind, seed) {
  const who = PEOPLE[kind], r = seeded(seed), s = store(), court = createCourt(s, { random: r }), office = createGantry(s, { random: r }), inv = createInvestigation(s, { random: r })
  const precincts = createPrecincts(s, stationsOf(Array.from({ length: 16 }, (_, i) => ['', (i % 4) * 3000, floor(i / 4) * 3000]), (x, z) => ['S' + x + '-' + z]))
  const cars = [60000, 120000, 240000], out = { events: 0, law: 0, earned: 0, booked: 0, warrants: 0, impounds: 0, raids: 0, hottest: 0, letters: 0, least: Infinity, hours: 0 }
  let cash = 8000, points = 0, docket = 0, lost = 0
  const between = ([a, b]) => a + r() * (b - a)
  const wallet = { get cash() { return cash }, spend(n) { if (n > cash) return false; cash -= n; out.law += n; return true } }
  const free = () => cars.map((_, i) => i).filter((i) => !court.holds(i))
  for (let day = 0; day < 40; day++) {
    const t = day * 24 + 8
    // The morning: the court, the pound, a warrant.
    court.tick(t)
    if (court.case && (court.warrant ? r() < 0.4 : court.phase(day * 24 + 9) === 'open' && r() < who.turnsUp)) {
      const v = court.hear({ early: 0.5, docket: Math.min(5, docket / 200), shootings: 0, shots: 0, damage: 0.1, blood: 'sober', hero: 0, cash }, 'guilty', day * 24 + 9)
      out.events++
      if (v.fine) wallet.spend(Math.min(cash, v.fine))
      docket = Math.max(0, docket + (v.docket ?? 0))
    }
    for (let k = 1; k < 5; k++) if (court.tick(t + k) === 'missed') out.warrants++
    if (court.service) while (court.service) court.served()
    // The wild one goes in at night for every second car, and gets away with it six times in ten.
    for (const p of [...court.pound]) if (kind === 'wild' && r() < 0.5) { court.breakOut(p.vehicle); court.breakOver(r() < 0.6) }
    for (const p of [...court.pound]) { const fee = court.fee(p.vehicle, t); if (cash > fee * 1.5) { wallet.spend(fee); court.release(p.vehicle) } }
    // The day itself.
    const lostHours = lost
    lost = 0
    const pay = between(who.work) * Math.max(0.3, 1 - lostHours / 24)
    cash += pay; out.earned += pay
    for (let g = 0; g < who.gantries; g++) { const fee = office.fee(22, t); if (!fee) continue; if (r() < who.dodge || !wallet.spend(fee)) { const m = office.missed(fee, t, true); if (m.wait) out.events++ } }
    if (office.waiting) office.met()
    if (r() < who.pays) office.pay(wallet)
    for (let h = 0; h < 24; h++) { const n = office.tick(day * 24 + h); if (n) { out.events++; if (n.type === 'letter') out.letters++ } }
    points = Math.max(0, points + who.points - 0.3)
    if (points > 12) { const n = office.stopped(); out.events++; wallet.spend(Math.min(cash, NO_LICENCE.fine)); if (n === NO_LICENCE.third && free().length > 1) { court.impound(free()[0], cars[free()[0]], t); out.impounds++; office.fresh() } }
    if (points > 9 && cash > TEST.price) { wallet.spend(TEST.price); points -= TEST.points; out.events++ }
    const chases = Math.round(between(who.chases))
    for (let c = 0; c < chases; c++) {
      const stars = between(who.stars), x = r() * 9000, z = r() * 9000
      out.events++
      docket += stars * 6
      precincts.earn(stars * 6, x, z)
      inv.note('escaped', { peak: stars }); if (stars > 6) inv.note('takedown')
      out.hottest = Math.max(out.hottest, precincts.hot()[0]?.attention ?? 0)
      if (r() >= who.caught) continue
      const ok = free(), vehicle = ok[Math.floor(r() * ok.length)], b = court.book({ stars, hours: t + 6 + c, vehicle, cars: ok.length - 1, value: cars[vehicle], raid: false })
      if (!b) { wallet.spend(Math.min(cash, 500 * stars)); continue }
      out.booked++
      const ways = court.choices({ cash, hours: t + 6 + c }), able = ways.filter((w) => w.can)
      assert.ok(ways.length === 4 && able.some((w) => !w.price), 'one way out is always free')
      const w = able.find((q) => q.id === (who.lawyer ? 'lawyer' : 'bail')) ?? able.find((q) => !q.price)
      // Sitting it out costs no money and no time at the wheel. Nobody gives his last rand for a night in his own bed. (Paid every
      // single time, a wild life costs nine tenths of what it earns.)
      const way = w.price > cash / 3 || r() < who.sits ? able.find((q) => !q.price) : w
      if (way.price) wallet.spend(way.price)
      lost += court.settle(way.id, t + 6 + c).hours
      assert.ok(free().length >= 1, 'never the last car')
      out.impounds += court.pound.some((p) => p.vehicle === vehicle) ? 1 : 0
    }
    precincts.tick(t + 12)
    for (const q of precincts.hot().filter((q) => q.attention > 60).slice(0, 1)) if (cash > 15000) { wallet.spend(BRAAI); precincts.braai(q.id, day) }
    inv.morning(day)
    if (inv.raid) { inv.raidOver(); out.raids++ }
    for (let k = 0; k < 40; k++) inv.frame(5, { docket: Math.min(5, docket / 250), cruising: true })
    out.least = Math.min(out.least, cash)
    out.hours += lostHours
  }
  return { ...out, cash }
}
for (const kind of Object.keys(PEOPLE)) test('forty days, ' + kind + ': neither broke nor left alone', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const o = live(kind, seed * 7919), share = o.law / o.earned
    assert.ok(o.least >= 0 && o.cash > 8000, 'he ends with more than he began: ' + o.cash)
    assert.ok(o.events >= (kind === 'wild' ? 80 : 25), 'events ' + o.events)
    assert.ok(share < (kind === 'wild' ? 1 : 0.4), 'the law takes ' + share.toFixed(2))
    assert.ok(kind === 'wild' ? o.booked >= 10 && o.hottest > 25 : o.booked <= 16 && o.warrants <= 3, kind + ' booked ' + o.booked)
    assert.ok(share > (kind === 'wild' ? 0.2 : 0.02))
  }
})
