// The docket and the licence in the Papers (public/lawpapers.js), and the folders they hang in (public/papers.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { docketFacts, licenceFacts, minutes, MEANS } from '../public/lawpapers.js'
import { folders, FOLDERS } from '../public/papers.js'
import { createWanted as createDocket, ranks } from '../public/wanted.js'
import { createCorruption, contacts } from '../public/corruption.js'
import { createLicence, DISCOUNT, ORDER, FORGIVE } from '../public/cameras.js'

const store = () => { const data = new Map(); return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) } }
const law = () => ({ docket: createDocket(store()), bent: createCorruption(store()), contacts })

test('a clean man has an empty folder, and nobody to phone', () => {
  const d = docketFacts(law())
  assert.equal(d.title, 'Clean')
  assert.equal(d.total, 0)
  assert.deepEqual(d.charges, [])
  assert.equal(d.next.title, ranks[1].title)
  assert.ok(d.people.every((p) => !p.has && p.says.includes('black market')))
  assert.equal(MEANS.length, ranks.length)
})

test('charges by how often, the way to the next level, a price for the clerk', () => {
  const l = law()
  for (let i = 0; i < 9; i++) l.docket.note('busted', { peak: 4 })
  l.docket.note('evaded-trap')
  const d = docketFacts({ ...l, owns: () => true })
  assert.ok(d.level > 0)
  assert.equal(d.charges[0][1], 9)
  assert.equal(d.total, 10)
  assert.ok(d.bar >= 0 && d.bar <= 1)
  const clerk = d.people.find((p) => p.id === 'clerk'), radio = d.people.find((p) => p.id === 'dispatcher')
  assert.ok(clerk.price > 0)
  assert.equal(radio.price, 0)
  assert.equal(radio.says, 'Nobody is after you.')
  assert.equal(docketFacts({ ...l, owns: () => true, heat: 3 }).people[0].price > 0, true)
})

test('a shooting stays on file and says so', () => {
  const l = law()
  l.docket.note('shooting')
  const d = docketFacts(l)
  assert.equal(d.shootings, 1)
  assert.ok(ranks.some((r) => r.title === d.marked))
})

test('a fine is half price, then full, then an order', () => {
  const licence = createLicence(store())
  const f = licence.speeding(82, 60, 1000)
  const at = (now, cash = 1e6) => licenceFacts({ licence, now, cash })
  assert.equal(at(1000).fines[0].tone, 'half')
  assert.equal(at(1000).due * 2, f.fine)
  assert.equal(at(1000).saved * 2, f.fine)
  assert.equal(at(1000 + DISCOUNT + 1).fines[0].tone, 'full')
  assert.equal(at(1000 + DISCOUNT + 1).due, f.fine)
  assert.equal(at(1000 + DISCOUNT + ORDER + 1).fines[0].tone, 'order')
  assert.equal(licence.order(1000 + DISCOUNT + ORDER + 1), true, 'the page and the patrol agree')
  assert.equal(at(1000, 0).can, false)
  assert.equal(at(1000, 0).some, false)
  licence.pay({ cash: 1e6, spend: () => true }, 1000)
  assert.equal(at(1000).due, 0)
})

test('with money for one of two fines he can pay one', () => {
  const licence = createLicence(store())
  licence.speeding(75, 60, 0)
  licence.speeding(99, 80, 0)
  const all = licenceFacts({ licence, now: 0, cash: 1e6 }), least = Math.min(...all.fines.map((f) => f.due)), l = licenceFacts({ licence, now: 0, cash: least })
  assert.equal(l.fines.length, 2)
  assert.equal(l.can, false)
  assert.equal(l.some, true)
})

test('suspended: how long, and when a point falls away', () => {
  const licence = createLicence(store())
  assert.equal(licence.fades(50), 0)
  for (let i = 0; i < 3; i++) licence.speeding(130, 60, 100)
  const l = licenceFacts({ licence, now: 100 })
  assert.equal(l.suspended, true)
  assert.equal(l.state, 'Suspended')
  assert.ok(l.back > 0)
  assert.equal(l.fades, FORGIVE)
  assert.equal(licence.suspended(100 + l.back + 1), false)
})

test('times in words', () => {
  assert.deepEqual([0, 1, 60, 61, 3600, 3900].map(minutes), ['now', '1 min', '1 min', '2 min', '1 h 00', '1 h 05'])
})

test('every page hangs in one folder, and a stranger under More', () => {
  const names = ['Money', 'Taxi', 'Races', 'Ladder', 'Drag nights', 'Story', 'KSS', 'Docket', 'Licence', 'Keys', 'Messages', 'Pigeons'], all = folders(names.map((tab) => ({ tab })))
  assert.deepEqual(all.flatMap((f) => f.pages.map((p) => p.tab)).sort(), [...names].sort())
  assert.deepEqual(all.at(-1), { name: 'More', pages: [{ tab: 'Pigeons' }] })
  assert.ok(all.length <= 6 && FOLDERS.every(([, tabs]) => tabs.length <= 4))
  assert.deepEqual(folders([{ tab: 'Money' }]).map((f) => f.name), ['Money'], 'no empty folders')
})
