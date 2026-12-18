// What Sbu carries (public/inventory.js), what its effects do (public/trip.js) and the blue side
// (public/blueside.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { BOOT, COURT_POINTS, EFFECTS, ITEMS, LAWS, ORDER, PERSONAL, POCKET, bootOf, createInventory } from '../public/inventory.js'
import { FADE_IN, feel } from '../public/trip.js'
import { BLUE, BLUE_JOBS, PROBATION, createBlueSide } from '../public/blueside.js'
import { vehicles } from '../public/model.js'
import { DRAWN, MISSING } from '../public/itemicons.js'

function store() {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
}
function purse(cash) {
  const log = [], awards = new Set()
  return {
    cash, log,
    spend(n, label) { if (n > this.cash) return false; this.cash -= n; log.push([-n, label]); return true },
    earn(n, label) { this.cash += n; log.push([n, label]) },
    award(id, n, label) { if (awards.has(id)) return false; awards.add(id); this.earn(n, label); return true },
  }
}
// The same "random" numbers every run.
function seq(...xs) { let i = 0; return () => xs[i++ % xs.length] }

test('every item is whole: a kind, a size, a law that exists, an effect or event that exists', () => {
  assert.equal(BOOT.length, vehicles.length, 'a boot for every vehicle')
  assert.deepEqual(MISSING, [], 'every item has an icon')
  assert.deepEqual(DRAWN.filter((id) => !ITEMS[id]), [], 'and no icon is left over')
  for (const id of ORDER) {
    const it = ITEMS[id]
    assert.ok(['drug', 'food', 'tool', 'cargo'].includes(it.kind), id)
    assert.ok(it.size >= 1 && it.stack >= 1, id)
    if (it.law) assert.ok(LAWS[it.law], `${id}: law ${it.law}`)
    if (it.use?.effect) assert.ok(EFFECTS[it.use.effect], id)
    if (it.kind === 'cargo') assert.ok(it.value > 0 && !it.buy && !it.use && !it.pocket, `${id}: cargo is handed over, delivered, never used`)
    else assert.ok(it.buy > 0, `${id}: for sale`)
    if (it.pocket) assert.equal(it.size, 1, `${id}: pocket things are small`)
  }
  // Every product and place is invented: no brand names in the catalogue.
  const text = JSON.stringify(ITEMS) + JSON.stringify(BLUE) + JSON.stringify(BLUE_JOBS)
  for (const brand of [/coca/i, /fanta/i, /red ?bull/i, /nando/i, /kfc/i, /saps/i, /hawks/i, /metro police/i]) assert.doesNotMatch(text, brand)
})

test('pockets first, then the boot; cargo only in the boot; the car decides how much', () => {
  const inv = createInventory(store())
  assert.equal(bootOf(12), 3)
  // A supercar's boot: one sweets box (2) fits, a bale (4) does not.
  assert.equal(inv.add('bale', 1, 12), 0)
  assert.equal(inv.add('sweetbox', 1, 12), 1)
  assert.equal(inv.add('sweetbox', 1, 12), 0)
  // Pocket things fill the pockets, then spill into the boot.
  assert.equal(inv.add('dagga', POCKET, 12), POCKET)
  assert.equal(inv.space(12).free, 1)
  assert.equal(inv.add('kota', 2, 12), 1)
  assert.equal(inv.space(12).free, 0)
  // In the bakkie there is room for a lot more, up to each item's stack.
  assert.equal(inv.add('bale', 10, 3), ITEMS.bale.stack)
  assert.ok(!inv.fits('bale', 1, 3))
  assert.equal(inv.remove('bale', 99), ITEMS.bale.stack)
  // Kept between visits.
  const s = store(), a = createInventory(s)
  a.add('shrooms', 2, 0)
  assert.equal(createInventory(s).count('shrooms'), 2)
})

test('buying and selling go through the wallet, and only what fits is sold to you', () => {
  const inv = createInventory(store()), w = purse(1000)
  assert.deepEqual(inv.buy('dagga', 2, w, { vehicle: 1 }), { ok: true, cost: 240 })
  assert.equal(w.cash, 760)
  assert.equal(inv.buy('spikes', 1, w, { vehicle: 1 }).reason, 'Not enough cash')
  assert.equal(inv.buy('bale', 1, w, { vehicle: 1 }).reason, 'Not for sale')
  const full = createInventory(store())
  full.add('sweetbox', 1, 12)
  assert.equal(full.buy('nitro', 1, purse(1e6), { vehicle: 12 }).reason, 'No room for it')
  assert.deepEqual(inv.sell('dagga', 1, w), { ok: true, paid: 80 })
  assert.equal(inv.sell('kota', 1, w).reason, 'Nobody here buys that')
  inv.add('crate', 1, 3)
  assert.equal(inv.sell('crate', 1, w, { price: 7000 }).paid, 7000, 'cargo is paid for by the crew at the drop')
})

test('using things: effects build up and run down, tools need their moment', () => {
  const inv = createInventory(store())
  inv.add('dagga', 3, 0); inv.add('shrooms', 1, 0); inv.add('kota', 1, 0); inv.add('plates', 1, 0); inv.add('nitro', 1, 0); inv.add('tape', 1, 0); inv.add('spikes', 1, 0)
  assert.equal(inv.use('dagga').effect, 'mellow')
  inv.use('dagga')
  let e = inv.effects().find((x) => x.id === 'mellow')
  assert.equal(e.level, 2)
  assert.ok(e.left > EFFECTS.mellow.seconds && e.left <= EFFECTS.mellow.seconds * 2)
  assert.equal(inv.count('dagga'), 1)
  // Tools: only when they can do something.
  assert.equal(inv.use('plates', { hidden: false }).ok, false)
  assert.equal(inv.use('plates', { hidden: true }).event, 'plates')
  assert.equal(inv.use('nitro', { boost: 1 }).ok, false)
  assert.equal(inv.use('nitro', { boost: 0.2 }).event, 'boost')
  assert.equal(inv.use('tape', { broken: 0 }).ok, false)
  assert.equal(inv.use('spikes', { chase: 0 }).ok, false)
  assert.equal(inv.use('bale').ok, false)
  // A kota brings you down: what is left of the effect is cut to 30 %.
  const before = inv.effects()[0].left
  assert.ok(inv.use('kota').sober)
  assert.ok(abs(inv.effects()[0].left - before * 0.3) < 1e-9)
  // Effects run out and say so.
  let ends = []
  for (let t = 0; t < 200; t++) ends.push(...inv.frame(1))
  assert.deepEqual(ends.map((n) => n.effect), ['mellow'])
  assert.equal(inv.effects().length, 0)
})
const { abs } = Math

test('the effects fade in and out, make the car harder to drive, and never easier', () => {
  const inv = createInventory(store())
  inv.add('shrooms', 2, 0)
  inv.add('dagga', 1, 0)
  assert.deepEqual(feel([], 0).filter, '')
  inv.use('shrooms')
  assert.equal(feel(inv.effects(), 0).filter, '', 'nothing at the first moment')
  inv.frame(FADE_IN)
  inv.use('dagga')
  inv.frame(FADE_IN)
  let worst = 1, sway = 0
  for (let t = 0; t < 60; t += 0.5) {
    const f = feel(inv.effects(), t)
    assert.ok(f.steer < 1 && f.steer > 0.5, `steer ${f.steer}`)
    assert.ok(f.cool >= 1 && f.hustle >= 1)
    worst = Math.min(worst, f.steer)
    sway = Math.max(sway, Math.abs(f.bias))
    assert.match(f.label, /Tripping/)
  }
  assert.ok(sway > 0.01, 'the wheel wanders on a trip')
  const f = feel(inv.effects(), 3)
  assert.match(f.filter, /hue-rotate/)
  assert.match(f.filter, /sepia/)
  assert.ok(f.cool === EFFECTS.mellow.cool && f.hustle === EFFECTS.trip.hustle)
  // The burner shows the units and changes nothing else.
  const b = createInventory(store())
  b.add('burner', 1, 0)
  b.use('burner')
  b.frame(FADE_IN)
  const r = feel(b.effects(), 1)
  assert.ok(r.radar && r.steer === 1 && r.filter === '')
})

test('a search finds what is not hidden well; a personal amount of dagga is a warning, more is dealing', () => {
  const inv = createInventory(store())
  inv.add('dagga', PERSONAL, 0)
  // Rolls under thorough × (1 − hide) find it.
  let r = inv.search({ random: () => 0 })
  assert.equal(r.charges.length, 1)
  assert.ok(r.charges[0].warn && r.fine === 0 && !r.court && r.personal)
  assert.equal(inv.count('dagga'), PERSONAL, 'a warning: not taken')
  inv.add('dagga', 1, 0)
  r = inv.search({ random: () => 0 })
  assert.equal(r.charges[0].law, 'dealing')
  assert.ok(r.court, 'dealing goes to court')
  assert.equal(inv.count('dagga'), 0, 'seized')
  // A sweets box is missed by a quick look far more often than a bale.
  const misses = (id) => {
    let missed = 0
    for (let i = 0; i < 400; i++) {
      const v = createInventory(store())
      v.add(id, 1, 3)
      if (!v.search({ random: seq((i + 0.5) / 400), thorough: 0.35 }).found.length) missed++
    }
    return missed / 400
  }
  assert.ok(misses('sweetbox') > 0.8 && misses('bale') < 0.7, `${misses('sweetbox')} ${misses('bale')}`)
  // Clean: nothing found, nothing charged. Legal things are never charges.
  const clean = createInventory(store())
  clean.add('kota', 2, 0); clean.add('tape', 1, 0)
  r = clean.search({ random: () => 0 })
  assert.deepEqual([r.charges.length, r.fine, r.court, r.text], [0, 0, false, 'Searched: nothing found'])
  // Several smaller charges together can still go to court.
  const many = createInventory(store())
  many.add('plates', 1, 3); many.add('spikes', 1, 3); many.add('shrooms', 1, 3); many.add('parcel', 1, 3)
  r = many.search({ random: () => 0 })
  assert.ok(r.points >= COURT_POINTS && r.court, String(r.points))
})

test('the blue side opens only through the deal, ranks up, pays once and can be lost on probation', () => {
  const s = store(), side = createBlueSide(s)
  assert.ok(!side.joined)
  assert.deepEqual(side.offers(), [])
  assert.ok(!side.open('kss-ride'))
  assert.ok(side.open('taxi'), 'other jobs are not the blue side\'s business')
  assert.equal(side.done('kss-ride'), null)
  assert.deepEqual(side.perks(), { docket: 1, scanner: false, chase: 1 })
  assert.ok(side.join('court'))
  assert.ok(!side.join('court'), 'once')
  assert.deepEqual(side.offers(), ['kss-ride', 'kss-stop'])
  assert.ok(!side.open('kss-boss'))
  let r
  for (let i = 0; i < 2; i++) r = side.done('kss-ride')
  assert.ok(r.promoted && r.title === 'Driver' && r.bonus === 3000)
  assert.ok(side.perks().scanner)
  const w = purse(0)
  assert.equal(side.settle(w).bonus, 3000)
  assert.equal(side.settle(w).bonus, 0, 'a bonus is paid once')
  // Kept between visits.
  assert.equal(createBlueSide(s).rank(), 1)
  // Probation: three failures in the first jobs end the deal.
  const p = createBlueSide(store())
  p.join('court')
  p.failed('kss-stop'); p.failed('kss-stop')
  assert.ok(p.joined)
  assert.ok(p.failed('kss-stop').ended)
  assert.ok(!p.joined && p.ended && p.offers().length === 0)
  // Past probation, failures cost nothing more.
  const q = createBlueSide(store())
  q.join('court')
  for (let i = 0; i < PROBATION; i++) q.done('kss-ride')
  for (let i = 0; i < 5; i++) q.failed('kss-ride')
  assert.ok(q.joined)
  // Every job a rank offers exists, and every job is offered by some rank.
  const offered = BLUE.ranks.flatMap((r) => r.offers ?? [])
  assert.deepEqual([...offered].sort(), BLUE_JOBS.map((j) => j.id).sort())
  for (const j of BLUE_JOBS) {
    assert.ok(j.police && ['run', 'stop'].includes(j.kind), j.id)
    if (j.kind === 'run') assert.match(j.text, /\{place\}/, j.id)
    if (j.kind === 'stop') assert.ok(j.pay > 0 && j.limit > 0 && vehicles[j.vehicle], j.id)
  }
})
