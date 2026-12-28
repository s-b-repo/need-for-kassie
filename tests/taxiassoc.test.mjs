// The associations away from the road: who runs what, how tension rises and falls, what each answer at a meeting is worth,
// which days nobody drives, and that nobody is ever locked out of the trade.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cleanRanks } from '../public/taxi.js'
import { ASSOCIATIONS, IDS, JOIN, TENSION, SHUT_FOR, BOXED, MEETING, STANDING, KNOWN, VOTE, CHAIR, RULES, STAY, MEDIATOR, OPEN, areaOf, ownerOf, colourOf, stayAway, stayNow, stayFare, blockadeChance, dayOf, monthOf, mediatorRanks, boxPrice, theyCome, createAssociations } from '../public/taxiassoc.js'

const map = JSON.parse(readFileSync(new URL('../public/map/index.json', import.meta.url))), more = JSON.parse(readFileSync(new URL('../public/map/places.json', import.meta.url))).add.filter((p) => p[1] === 'rank')
const ranks = cleanRanks(map.pois.concat(more), map.places), owned = ranks.filter((r) => ownerOf(r)), of = (id) => owned.find((r) => ownerOf(r) === id)
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const LONG = { carried: 500, played: 1000 }

test('five associations with ranks of their own; stations and malls are open to anybody', () => {
  assert.equal(IDS.length, 5)
  for (const id of IDS) { const n = owned.filter((r) => ownerOf(r) === id).length; assert.ok(n >= 4, ASSOCIATIONS[id].name + ' runs ' + n) }
  assert.ok(ranks.filter((r) => !ownerOf(r)).every((r) => r.kind !== 'rank') && ranks.some((r) => !ownerOf(r)))
  assert.equal(new Set(IDS.map((id) => ASSOCIATIONS[id].colour)).size, 5)
  for (const r of ranks) assert.equal(colourOf(r), ownerOf(r) ? ASSOCIATIONS[ownerOf(r)].colour : OPEN)
  const by = (name) => ownerOf(ranks.find((r) => r.at === name))
  assert.equal(by('Soweto'), 'star'); assert.equal(by('Germiston'), 'reef'); assert.equal(by('Bosman'), 'jacaranda'); assert.equal(by('Sandton'), 'crown'); assert.equal(by('Drieziek'), 'farm')
  assert.equal(new Set(['Bree Street', 'Noord', 'Faraday'].map(by)).size, 3, 'three of them share the middle of town')
  assert.equal(areaOf(18853, -28134), 'jacaranda'); assert.equal(ownerOf(null), null)
})

test('the names are invented: none of the real associations, and nobody in it carries a weapon', () => {
  const real = /nanduwe|wata|\bata\b|alta|rata|saldta|duta|dorljota|jesta|masta|armsta|santaco|ntc|codeta|cata|faraday taxi|soweto taxi|diepmeadow|dube/i
  const words = readFileSync(new URL('../public/taxiassoc.js', import.meta.url), 'utf8') + readFileSync(new URL('../public/taxitalk.js', import.meta.url), 'utf8')
  for (const id of IDS) { const a = ASSOCIATIONS[id]; assert.doesNotMatch(a.name + ' ' + a.chair, real); assert.ok(a.name.length < 18 && a.area && a.chair) }
  assert.doesNotMatch(words, /\b(gun|guns|shoot|shot|kill|knife|blood|dead|war|hitman|bullet)\b/i)
})

test('tension rises with loads and hands, wears off by itself, and stays between 0 and 100', () => {
  const a = createAssociations({}), r = of('star')
  assert.equal(a.tension('star'), 0)
  a.loaded(r, { ...LONG, carried: 10 }); assert.equal(a.tension('star'), TENSION.guest, 'a new driver is let off lightly')
  a.loaded(r, LONG); assert.equal(a.tension('star'), TENSION.guest + TENSION.load)
  a.loaded(r, { ...LONG, people: 5 }); assert.equal(a.tension('star'), TENSION.guest + TENSION.load * 1.5, 'half a load, half the trouble')
  a.hailed('star', LONG); assert.equal(a.tension('star'), 13); a.hailed('star', { carried: 5 }); assert.equal(a.tension('star'), 13)
  assert.deepEqual(a.loaded(ranks.find((x) => !ownerOf(x)), LONG), { id: null, levy: 0, crossed: [] })
  a.calm(1000); a.calm(1000 + TENSION.calm * 3 + 10); assert.equal(a.tension('star'), 10); a.calm(1000 + TENSION.calm * 3 + 20); assert.equal(a.tension('star'), 10, 'the rest of a point is not lost'); a.calm(1000 + TENSION.calm * 4); assert.equal(a.tension('star'), 9)
  a.calm(1e7); assert.equal(a.tension('star'), 0)
  const random = rng(5)
  for (let k = 0; k < 4000; k++) {
    const id = IDS[Math.floor(random() * 5)], what = random()
    if (what < 0.5) a.loaded(owned[Math.floor(random() * owned.length)], { carried: 900, played: k * 60, stay: random() < 0.1 }); else if (what < 0.7) a.hailed(id, { carried: 900 }); else if (what < 0.75) a.meet(id, ['pay', 'share', 'refuse'][Math.floor(random() * 3)]); else if (what < 0.78) a.box(id); else if (what < 0.785) a.join(id); else a.calm(k * 60)
    for (const x of IDS) assert.ok(a.tension(x) >= 0 && a.tension(x) <= 100)
    assert.equal(a.side ? a.tension(a.side) : 0, 0)
  }
})

test('each line is crossed once on the way up, and again only after it has cooled', () => {
  const a = createAssociations({}), r = of('reef'), seen = []
  for (let k = 0; k < 20; k++) seen.push(...a.loaded(r, LONG).crossed)
  assert.deepEqual(seen, ['warn', 'talk', 'box', 'shut'])
  assert.equal(a.closedFor(r, 1000), SHUT_FOR); assert.equal(a.closedFor(r, 1000 + SHUT_FOR), 0); assert.equal(a.closedFor(owned.find((x) => ownerOf(x) === 'reef' && x !== r), 1000), 0, 'only that rank')
  a.box('reef'); assert.equal(a.tension('reef'), 100 - BOXED); assert.deepEqual(a.loaded(r, { ...LONG, played: 9999 }).crossed, []); a.box('reef'); a.box('reef'); assert.ok(a.tension('reef') < TENSION.warn)
  assert.deepEqual(a.raise('reef', 60), ['warn', 'talk', 'box', 'shut'].slice(0, a.tension('reef') >= 90 ? 4 : 3))
  assert.equal(theyCome(69, 0), false); assert.equal(theyCome(70, 0.99, { first: true }), true); assert.equal(theyCome(75, 0.99), false); assert.equal(theyCome(75, 0.1), true); assert.equal(theyCome(45, 0.1), false); assert.equal(theyCome(45, 0.1, { stay: true }), true)
  assert.equal(boxPrice(70), 500); assert.equal(boxPrice(100), 1500); for (let t = 40; t <= 100; t++) assert.ok(boxPrice(t) >= 500 && boxPrice(t) <= 1500 && boxPrice(t) % 50 === 0)
})

test('every answer at a meeting lowers the danger or gives something', () => {
  const hot = (part = {}) => { const a = createAssociations(part); a.raise('farm', 66); return a }
  const pay = hot(); assert.deepEqual(pay.meet('farm', 'pay'), { pay: MEETING.price, respect: 0, crossed: [] }); assert.equal(pay.tension('farm'), MEETING.to)
  const share = hot(), r = of('farm'); assert.equal(share.meet('farm', 'share').pay, 0); assert.equal(share.tension('farm'), 0); assert.equal(share.cut(r), 0.7); assert.equal(share.cut(of('star')), 1)
  for (let k = MEETING.trips - 1; k >= 0; k--) assert.equal(share.shared(r), k); assert.equal(share.cut(r), 1, 'after ten loads it is his again'); assert.equal(share.shared(r), 0)
  // A closed rank opens the moment they have been talked to, and stays shut for whoever refuses.
  for (const answer of ['pay', 'share', 'refuse']) { const a = createAssociations({}); for (let k = 0; k < 17; k++) a.loaded(r, LONG); assert.equal(a.closedFor(r, 1000), SHUT_FOR); a.meet('farm', answer); assert.equal(a.closedFor(r, 1000), answer === 'refuse' ? SHUT_FOR : 0) }
  const no = hot(); assert.equal(no.meet('farm', 'refuse').respect, 1); assert.equal(no.tension('farm'), 66 + MEETING.more); assert.equal(no.met, 1)
})

test('joining: their ranks fill faster and cost a levy, their quarrels are yours, and you can always load there', () => {
  const part = {}, a = createAssociations(part), r = of('crown')
  assert.equal(a.mayJoin('crown', 179).ok, false); assert.equal(a.mayJoin('crown', 180).ok, true); a.raise('crown', 61); assert.equal(a.mayJoin('crown', 500).ok, false, 'talk first'); a.meet('crown', 'pay')
  a.raise('reef', 50)
  a.join('crown'); assert.equal(a.side, 'crown'); assert.equal(a.tension('crown'), 0); assert.ok(a.tension('star') > 20 && a.tension('star') < TENSION.warn, 'an old grudge'); assert.equal(a.mayJoin('crown', 500).ok, false)
  assert.equal(a.tension('reef'), 22, 'what they held against you alone is forgotten')
  assert.deepEqual(a.loaded(r, LONG), { id: 'crown', levy: JOIN.levy, crossed: [] }); assert.equal(a.faster(r), JOIN.faster); assert.equal(a.faster(of('star')), 1)
  // However bad it gets with everybody else.
  for (const id of IDS) for (let k = 0; k < 30; k++) a.loaded(of(id), LONG)
  for (const x of owned) if (ownerOf(x) === 'crown') assert.equal(a.closedFor(x, 1000), 0)
  for (const x of ranks) if (!ownerOf(x)) assert.equal(a.closedFor(x, 1000), 0)
  a.calm(1); a.calm(1e8); assert.equal(a.tension('star'), 34, 'it cools down to the old grudge and no further')
  // Standing, a vote a month, and no levy at the top.
  const month = monthOf(new Date(2026, 11, 25)), titles = []
  assert.equal(a.mayVote(month), false)
  for (let k = 0; k < 95; k++) { const t = a.earn(1); if (t) titles.push([a.standing, t]) }
  assert.deepEqual(titles, STANDING.slice(1)); assert.ok(a.known && KNOWN < VOTE && VOTE < CHAIR); assert.equal(a.levy(month), 0)
  assert.equal(a.vote('nothing', month), false); assert.equal(a.vote('late', month), true); assert.equal(a.vote('levy', month), false, 'once a month'); assert.ok(a.late(r, month)); assert.equal(a.late(r, month + 1), false); assert.ok(a.mayVote(month + 1))
  assert.equal(a.vote('paint', month + 1), true); assert.ok(Math.abs(a.faster(r, month + 1) - 1.32) < 1e-9); assert.equal(Object.keys(RULES).length, 3)
  const b = createAssociations({ side: 'crown', standing: 41, vote: { rule: 'levy', month } }); assert.equal(b.levy(month), 10); assert.equal(b.levy(month + 1), JOIN.levy); b.loaded(r, { ...LONG, stay: true }); assert.equal(b.standing, 38, 'and on a stay-away they do not like it either')
  const again = createAssociations(JSON.parse(JSON.stringify(part))); assert.equal(again.side, 'crown'); assert.equal(again.standing, 95); assert.equal(again.tension('star'), 34)
})

test('stay-aways: the same for the same date, one day in fourteen, never two in a row, and told the evening before', () => {
  const days = []
  for (let k = 0; k < 2800; k++) { const d = new Date(2026, 0, 1 + k, 15), s = stayAway(d); assert.deepEqual(stayAway(new Date(2026, 0, 1 + k, 3)), s); if (s) { days.push(k); assert.ok(s.times >= 1.5 && s.times <= 2 && s.about) } }
  assert.ok(days.length >= 198 && days.length <= 202, days.length + ' in 2 800 days'); for (let k = 1; k < days.length; k++) assert.ok(days[k] - days[k - 1] > 1)
  assert.equal(stayNow(new Date(2026, 11, 25, 17, 51), 17.85), null, 'not on the first evening anybody plays this year')
  const day = new Date(2026, 0, 1 + days[3], 12), eve = new Date(2026, 0, days[3], 12), next = new Date(2026, 0, 2 + days[3], 12)
  assert.equal(stayNow(eve, 16.9), null); assert.equal(stayNow(eve, 17), 'tomorrow'); assert.equal(stayNow(day, 4.9), 'tomorrow'); assert.equal(stayNow(day, 5), 'today'); assert.equal(stayNow(day, 19.9), 'today'); assert.equal(stayNow(day, 20), null); assert.equal(stayNow(next, 10), null)
  assert.equal(stayNow(day, 12, dayOf(day)), null, 'called off'); assert.equal(stayNow(eve, 18, dayOf(eve)), 'tomorrow')
  for (let k = 0; k < 24; k++) { const f = stayFare(stayAway(day), k); assert.ok(f >= 1.5 && f <= 2.5) } assert.ok(stayFare({ times: 1.6 }, 7) > stayFare({ times: 1.6 }, 12))
  assert.equal(blockadeChance(2000), STAY.blockade); assert.equal(blockadeChance(8000), 0.5); assert.ok(blockadeChance(1e6) < 1)
})

test('the mediator: three ranks wherever you are, two tries a day, and a quarrel that is smaller afterwards', () => {
  for (const [x, z] of [[4500, 22500], [18500, -28000], [-9000, 26000], [22000, 23000], [-6000, 60000], [5593, 11917], [40000, -30000]]) { const m = mediatorRanks(ranks, { x, z }); assert.equal(new Set(m.ranks).size, 3); assert.ok(m.ranks.every(ownerOf)) }
  const town = mediatorRanks(ranks, { x: 4500, z: 22500 }); assert.ok(town.way > 2500 && town.way < 6000, town.way + ' m')
  const a = createAssociations({ side: 'star' }), today = 20600
  assert.ok(a.mayDrive(today)); a.tried(today); assert.ok(a.mayDrive(today)); a.tried(today); assert.equal(a.mayDrive(today), false); assert.ok(a.mayDrive(today + 14))
  a.raise('crown', 40); assert.equal(a.tension('crown'), 74); assert.deepEqual([a.worst().a, a.worst().b], ['crown', 'star'])
  const r = a.settle(today + 14); assert.deepEqual([r.a, r.b], ['crown', 'star']); assert.equal(a.tension('crown'), 74 - MEDIATOR.calm); assert.equal(a.standing, MEDIATOR.standing); assert.equal(a.over, today + 14); assert.equal(a.mayDrive(today + 14), false)
  const b = createAssociations({}); b.raise('reef', 50); b.settle(7); assert.equal(b.tension('reef'), 30, 'whoever drives him is thanked by all of them'); assert.equal(b.quarrel('crown', 'star'), 0); b.calm(1); b.calm(1 + TENSION.calm * 20); assert.equal(b.quarrel('crown', 'star'), 10, 'it comes back slowly')
})

test('a damaged save starts over quietly', () => {
  for (const bad of [{ side: 'x', pairs: [1], closed: 'no', share: { crown: 'a', x: 4 }, standing: -4, vote: { rule: 'x' }, over: 'y', drives: 7 }, { side: 7, pairs: { 'a|b': NaN, crown: 5, 'star|you': 900 }, standing: 1e99, at: null, drives: ['x', 1] }]) {
    const a = createAssociations(bad)
    assert.equal(a.side, null); assert.equal(a.standing >= 0, true); assert.equal(a.rule(1), null); for (const id of IDS) assert.ok(a.tension(id) >= 0 && a.tension(id) <= 100)
    assert.ok(a.mayDrive(5)); assert.equal(a.closedFor(owned[0], 0), 0); a.loaded(owned[0], LONG); a.calm(1); JSON.stringify(bad)
  }
})
