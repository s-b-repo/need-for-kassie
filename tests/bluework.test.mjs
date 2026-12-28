// The KSS side in free roam: suspicion, the court door, the way back (blueside.js) and the ten jobs' own rules (bluework.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createBlueSide, courtDoor, BLUE, BLUE_JOBS, SUSPICION, WARN, COOL, STING, DOOR, TIPS, BACK } from '../public/blueside.js'
import { WORK, TEAM, DUTY, LIGHT, URGENT, REST, payFor, target, shelf, urgent, rankFor, createLight, createNoise, createShare, tooBusy, courtScenes, takenScene, refusedScene, promotionScene, offerText, minutes } from '../public/bluework.js'
import { NETWORKS, createNetworks } from '../public/networks.js'
import { SETS, plan } from '../public/cutscene.js'
import { sceneFor, streetScene, crossing } from '../public/streetscenes.js'
import { rankScene, sceneOf } from '../public/saga.js'

const store = (seed = {}) => { const data = new Map(Object.entries(seed)); return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) } }
const wallet = (cash = 0) => { const paid = new Set(); return { cash, award(id, n) { if (paid.has(id)) return false; paid.add(id); this.cash += n; return true }, spend(n) { if (n > this.cash) return false; this.cash -= n; return true } } }
const KEY = 'need-for-kassie:blueside:1'
const clips = readFileSync(new URL('../public/assets/soundstage.json', import.meta.url), 'utf8')
const recorded = new Set(clips.match(/"(?:court|blue|brief|cross)-[a-z0-9-]+"/g).map((x) => x.slice(1, -1)))

test('every KSS job has its numbers, somebody who talks, a briefing and a rank that opens it', () => {
  for (const j of BLUE_JOBS) {
    assert.ok(WORK[j.id], j.id)
    assert.equal(DUTY[j.id], j)
    const t = TEAM[j.id]
    for (const k of ['open', 'half', 'late', 'hurt', 'won', 'lost']) assert.ok(t[k]?.length, j.id + ' ' + k)
    assert.ok(t.name && /^#/.test(t.colour))
    assert.ok(BLUE.ranks[rankFor(j.id)].offers.includes(j.id))
    const brief = streetScene(sceneFor('blue-brief', { job: j.id }))
    assert.ok(brief, j.id)
    for (const l of brief.lines) if (l[0]) assert.ok(recorded.has(l[2].id), l[2].id)
  }
})

test('nobody and nothing real is named, and nothing is shouted that should not be', () => {
  const all = JSON.stringify([TEAM, courtScenes({ stars: 7, title: 'Wanted', refused: 2 }), offerText(0), offerText(1)])
  assert.doesNotMatch(all, /\b(SAPS|JMPD|Hawks|Flying Squad|Metro Police|Tracker|Netstar|Eskom|Joburg Metro)\b/i)
  assert.doesNotMatch(all, /fuck|shit|kaffir|bitch/i)
})

test('pay goes by the distance, the rank and in tens of rand', () => {
  assert.equal(payFor(DUTY['kss-ride'], 2, 1), 1500)
  assert.equal(payFor(DUTY['kss-ride'], 3, 1.15), 2070)
  assert.equal(payFor(DUTY['kss-boss'], 9, 1.75), 28000)
  assert.equal(payFor(DUTY['kss-blood'], -3, 1), 2000)
})

test('any network is whoever holds the ground, or else the strongest', () => {
  const list = [{ id: 'ghost', influence: 0.8 }, { id: 'silk', influence: 1.2 }, { id: 'line', influence: 1 }]
  assert.equal(target('any', list, { network: 'line' }), 'line')
  assert.equal(target('any', list, null), 'silk')
  assert.equal(target('any', list, { network: null }), 'silk')
  assert.equal(target('copper', list, { network: 'line' }), 'copper')
  assert.equal(target(undefined, list), null)
  // A boss who was just caught is with his lawyer: the next one, and nobody when all of them are.
  assert.equal(target('any', list, { network: 'line' }, (id) => id === 'line'), 'silk')
  assert.equal(target('any', list, { network: 'line' }, () => true), null)
  for (const j of BLUE_JOBS) if (j.against && j.against !== 'any') assert.ok(NETWORKS.some((n) => n.id === j.against))
})

test('a raid hurts the network and what it thinks of him; three of them mark him', () => {
  const nets = createNetworks([{ name: 'Orlando', x: 0, z: 0 }], store())
  const before = nets.list.find((n) => n.id === 'ghost')
  nets.note('raid', { network: 'ghost' })
  const after = nets.list.find((n) => n.id === 'ghost')
  assert.equal(after.standing, before.standing - 8)
  assert.ok(after.influence < before.influence)
  nets.note('raid', { network: 'ghost' }); nets.note('raid', { network: 'ghost' })
  assert.ok(nets.standing('ghost') <= -20)
})

test('twenty jobs reach the top, open every job on the way and pay each bonus once', () => {
  const side = createBlueSide(store()), w = wallet()
  side.join('court')
  assert.deepEqual(shelf(side).filter((s) => s.open).map((s) => s.def.id).sort(), ['kss-ride', 'kss-stop'])
  for (let i = 0; i < 20; i++) { side.done('kss-ride'); side.settle(w); side.settle(w) }
  assert.equal(side.rank(), 5)
  assert.equal(w.cash, 3000 + 9000 + 22000 + 50000 + 120000)
  assert.ok(shelf(side).every((s) => s.open))
  assert.equal(shelf(side)[0].rank, 4)
})

test('the captain needs what he has done least, so the work goes round; the two that pay a fortune do not', () => {
  const box = store(), side = createBlueSide(box)
  assert.equal(urgent(side), null, 'nobody needs him before the deal')
  side.join('court')
  const seen = []
  for (let k = 0; k < 24; k++) { const id = urgent(side); assert.equal(shelf(side, id)[0].def.id, id); seen.push(id); side.done(id) }
  assert.deepEqual(seen.slice(0, 2).sort(), ['kss-ride', 'kss-stop'])
  assert.deepEqual(seen.slice(2, 4).sort(), ['kss-escort', 'kss-recover'], 'new work first')
  assert.equal(new Set(seen.slice(0, 16)).size, 10, 'all ten before long')
  assert.ok(BLUE_JOBS.every((j) => side.did(j.id) >= 2))
  // The bag that has just been stopped, and a boss who has just been caught.
  assert.deepEqual(Object.keys(REST).sort(), ['kss-boss', 'kss-ledger'])
  assert.equal(side.resting('kss-ledger', 500), 0)
  side.rest('kss-ledger', REST['kss-ledger'], 500)
  assert.equal(side.resting('kss-ledger', 500), REST['kss-ledger'])
  assert.notEqual(urgent(side, (id) => (id === 'kss-ledger' ? side.resting(id, 500) : 0)), 'kss-ledger')
  const again = createBlueSide(box)
  assert.deepEqual([again.did('kss-boss'), again.resting('kss-ledger', 800), again.resting('kss-ledger', 500 + REST['kss-ledger'])], [side.did('kss-boss'), REST['kss-ledger'] - 300, 0])
  assert.ok(again.resting('kss-ledger', 0) <= 3600)
  // Rubbish in the save is no work and no waiting.
  const odd = createBlueSide(store({ [KEY]: JSON.stringify({ joined: true, jobs: 20, did: { 'kss-ride': -4, 'kss-stop': 'x', nothing: 9 }, rests: { 'kss-boss': 'soon', 'boss:silk': null } }) }))
  assert.deepEqual([odd.did('kss-ride'), odd.did('kss-stop'), odd.did('nothing'), odd.resting('kss-boss'), odd.resting('boss:silk')], [0, 0, 0, 0, 0])
  assert.ok(URGENT > 0 && URGENT <= 0.3)
})

test('suspicion climbs with crew work, less with a hoodie, and wears off with KSS work and time', () => {
  const side = createBlueSide(store())
  assert.equal(side.suspect('crew').added, 0)
  side.join('court')
  assert.deepEqual(side.suspect('crew'), { suspicion: 12, added: 12, event: null })
  assert.equal(side.suspect('crew', { hidden: true }).added, 6)
  assert.equal(side.suspect('network').suspicion, 26)
  assert.equal(side.suspect('seen').suspicion, 46)
  assert.equal(side.suspect('duty').added, SUSPICION.duty)
  side.cool(COOL * 10)
  assert.equal(side.suspicion, 30)
  side.cool(1e6)
  assert.equal(side.suspicion, 0)
  assert.equal(side.suspect('duty').suspicion, 0)
})

test('she asks once at sixty, again only after it has calmed down, and at a hundred it is over', () => {
  const s = store(), side = createBlueSide(s)
  side.join('court')
  const events = []
  for (let i = 0; i < 5; i++) events.push(side.suspect('crew').event)
  assert.deepEqual(events, [null, null, null, null, 'warning'])
  assert.equal(side.suspicion, WARN)
  assert.equal(side.suspect('crew').event, null)
  side.cool(COOL * 50)
  for (let i = 0; i < 4; i++) events.push(side.suspect('crew').event)
  assert.equal(events.filter((e) => e === 'warning').length, 2)
  let last
  while (side.joined) last = side.suspect('seen', { played: 5000 })
  assert.equal(last.event, 'sting')
  assert.equal(last.suspicion, 100)
  assert.ok(side.ended && !side.joined)
  assert.equal(side.suspect('crew').event, null)
  // A sting cannot be driven away from by closing the game.
  assert.ok(createBlueSide(s).ended)
  assert.equal(STING.stars, 4)
})

test('a raid is sold by rank, once in a while, and she notices', () => {
  const side = createBlueSide(store())
  assert.equal(side.tip(0).ok, false)
  side.join('court')
  assert.deepEqual(TIPS.pay, [5000, 9000, 15000, 22000, 30000, 40000])
  assert.equal(TIPS.pay.length, BLUE.ranks.length)
  const t = side.tip(100)
  assert.ok(t.ok && t.pay === 5000 && t.suspicion === 25)
  assert.equal(side.tip(200).ok, false)
  assert.equal(side.tipIn(200), TIPS.wait - 100)
  assert.ok(side.tip(100 + TIPS.wait).ok)
  // A hoodie does not hide a phone call.
  assert.equal(createBlueSide(store({ [KEY]: JSON.stringify({ joined: true, jobs: 3 }) })).suspect('tip', { hidden: true }).added, 25)
})

test('the court door: big or wanted, after the first chapter, not joined, one bust in five', () => {
  const yes = { peak: 5, docket: 0, joined: false, ended: false, chapters: 1, busts: 5 }
  assert.ok(courtDoor(yes))
  assert.ok(courtDoor({ ...yes, peak: 1, docket: 3 }))
  assert.ok(!courtDoor({ ...yes, peak: 4, docket: 2 }))
  assert.ok(!courtDoor({ ...yes, chapters: 0 }))
  assert.ok(!courtDoor({ ...yes, joined: true }))
  assert.ok(!courtDoor({ ...yes, ended: true }))
  assert.ok(!courtDoor({ ...yes, busts: DOOR.busts - 1 }))
  const side = createBlueSide(store())
  assert.equal(side.busts, DOOR.busts)
  side.busted(true)
  assert.equal(side.busts, 0)
  let hearings = 0
  for (let i = 0; i < 20; i++) { const open = courtDoor({ ...yes, busts: side.busted() }); if (open) { hearings++; side.busted(true) } }
  assert.equal(hearings, 4)
})

test('the deal can always come back: after some driving, at a price that grows, with the rank kept', () => {
  const side = createBlueSide(store()), w = wallet(20000)
  assert.equal(side.back(0), null)
  side.join('court')
  side.done('kss-ride'); side.done('kss-ride')
  for (let i = 0; i < 3; i++) side.failed('kss-stop', 1000)
  assert.ok(side.ended)
  assert.deepEqual(side.back(1000), { open: false, wait: BACK.failed.wait, price: 8000, why: 'failed' })
  assert.equal(side.goBack(w, 1000), false)
  const later = 1000 + BACK.failed.wait
  assert.ok(side.back(later).open)
  assert.ok(side.goBack(w, later))
  assert.equal(w.cash, 12000)
  assert.ok(side.joined && side.rank() === 1 && side.suspicion === 0)
  while (side.joined) side.suspect('seen', { played: later })
  assert.equal(side.back(later).why, 'sting')
  assert.equal(side.back(later).price, 50000)
  assert.equal(side.goBack(w, later + BACK.sting.wait), false)
  // A save whose clock is behind does not lock him out for longer than the wait.
  assert.equal(side.back(0).wait, BACK.sting.wait)
})

test('an old save and a broken one read as they are meant', () => {
  const old = createBlueSide(store({ [KEY]: JSON.stringify({ joined: true, jobs: 6, fails: 1, ended: false, how: 'court', cases: 2, last: 'deal' }) }))
  assert.ok(old.joined && old.rank() === 2 && old.suspicion === 0 && old.busts === DOOR.busts && old.refused === 0)
  assert.ok(old.once('monday') && !old.once('monday'))
  const bad = createBlueSide(store({ [KEY]: JSON.stringify({ joined: 1, jobs: 'x', suspicion: 900, told: 'no', busts: -3, endedAt: 'z', lastTip: null }) }))
  assert.equal(bad.suspicion, 100)
  assert.equal(bad.busts, 0)
  assert.equal(bad.tipIn(50), 0)
  const s = store(), a = createBlueSide(s)
  a.join('court'); a.suspect('crew'); a.refuse(); a.once('colonel'); a.busted(true)
  const b = createBlueSide(s)
  assert.ok(b.suspicion === 12 && b.refused === 1 && b.busts === 0 && !b.once('colonel'))
})

test('the dash light: 45 seconds, then 120 until the next, less when it is put out early', () => {
  const l = createLight()
  assert.ok(l.ready && !l.on)
  assert.ok(l.use())
  assert.ok(!l.use())
  let out = 0
  for (let t = 0; t < LIGHT.on + 1; t += 0.5) if (l.frame(0.5)) out++
  assert.equal(out, 1)
  assert.ok(!l.on && !l.ready)
  for (let t = 0; t < LIGHT.wait; t += 0.5) l.frame(0.5)
  assert.ok(l.ready)
  l.use(); l.frame(9); l.stop()
  assert.equal(Math.round(l.wait), 24)
  assert.ok(l.charge > 0.75)
})

test('a quiet convoy is never heard; speed, crashes and a lookout are what they hear', () => {
  const quiet = createNoise()
  for (let t = 0; t < 120; t += 0.1) assert.equal(quiet.frame(0.1, { speed: 21 }), false)
  assert.equal(quiet.level, 0)
  const run = (o) => { const n = createNoise(); let t = 0; while (!n.frame(0.1, o) && t < 200) t += 0.1; return t }
  assert.ok(run({ speed: 30 }) < 8 && run({ speed: 30 }) > 2)
  assert.ok(run({ speed: 30, lookout: true }) < run({ speed: 30 }) * 0.6)
  const n = createNoise()
  n.frame(0.1, { speed: 20, knocks: 1 }); n.frame(0.1, { speed: 20, knocks: 1 }); n.frame(0.1, { speed: 20, knocks: 1 })
  assert.equal(n.heard, false)
  assert.equal(n.frame(0.1, { speed: 20, knocks: 1 }), true)
  assert.equal(n.frame(0.1, { speed: 90 }), false)
})

test('a share of the pay that knocks take from, down to its floor', () => {
  const s = createShare(WORK['kss-blood'])
  assert.equal(s.of(5000), 5000)
  s.hit(); s.hit()
  assert.equal(s.of(5000), 4000)
  assert.equal(s.lost, 20)
  for (let i = 0; i < 20; i++) s.hit()
  assert.equal(s.of(5000), 1500)
})

test('a main road, traffic or people make a place too busy for Tactical', () => {
  assert.ok(tooBusy({ kind: 2 }))
  assert.ok(tooBusy({ kind: 6, cars: 5 }))
  assert.ok(tooBusy({ kind: 6, people: 9 }))
  assert.ok(!tooBusy({ kind: 6, cars: 1, people: 3 }))
})

test('the court in free roam: recorded lines that fit, new ones for this bust, on sets that exist', () => {
  for (const o of [{ stars: 5, title: 'Clean' }, { stars: 8, title: 'Public enemy', refused: 1 }, { stars: 1, title: 'Wanted', refused: 0 }]) {
    const scenes = courtScenes(o)
    assert.deepEqual(scenes.map((s) => s.set), ['cell', 'court', 'court', 'cell'])
    let voiced = 0
    for (const s of [...scenes, takenScene({}), refusedScene({ refused: o.refused ?? 1 })]) {
      assert.ok(SETS[s.set])
      for (const l of s.lines) {
        assert.ok(l && l[1], s.id)
        if (l[2]?.id) { voiced++; assert.ok(recorded.has(l[2].id), l[2].id) }
      }
      assert.equal(plan(s.set, s.lines, s.cast).length, s.lines.length)
    }
    assert.ok(voiced >= 14)
    // Nothing of the first race is told as if it had been this chase.
    assert.doesNotMatch(JSON.stringify(scenes), /Orlando|taxi rank|forty rand|Forty rand|two units in a ditch/)
  }
  assert.match(JSON.stringify(courtScenes({ stars: 6, title: 'Wanted' })[0]), /6 stars.*Wanted/)
})

test('once she is a captain nobody calls her a lieutenant, and only the changed lines lose their voice', () => {
  const as = (captain) => [...courtScenes({ stars: 6, title: 'Wanted', captain }), takenScene({ captain }), refusedScene({ refused: 1, captain }), refusedScene({ refused: 3, captain })]
  const was = as(false), now = as(true)
  assert.match(JSON.stringify(was), /Lieutenant/)
  assert.doesNotMatch(JSON.stringify(now), /ieutenant/)
  now.forEach((sc, i) => {
    assert.equal(plan(sc.set, sc.lines, sc.cast).length, was[i].lines.length)
    sc.lines.forEach((l, k) => { const before = was[i].lines[k]; assert.equal(l[2]?.id, l[1] === before[1] ? before[2]?.id : undefined) })
  })
  assert.match(offerText(0, true), /Captain Mokoena/)
  // Her own promotion is Kestrel's news only while it is news.
  assert.match(JSON.stringify(promotionScene(3)), /new pips/)
  const known = promotionScene(3, { captain: true })
  assert.doesNotMatch(JSON.stringify(known), /pips|ieutenant/)
  assert.equal(plan(known.set, known.lines, known.cast).length, 3)
  for (let r = 1; r < BLUE.ranks.length; r++) assert.ok(promotionScene(r).lines.length >= 3)
})

test('every scene the KSS side asks for exists, with its clips', () => {
  const ids = ['blue-monday', 'blue-warning', 'blue-colonel', 'cross-ghost', 'cross-ledger']
  for (const id of ids) for (const l of streetScene(id).lines) if (l[0]) assert.ok(recorded.has(l[2].id), l[2].id)
  for (let r = 1; r < BLUE.ranks.length; r++) for (const l of sceneOf(rankScene(r)).lines) if (l[0]) assert.ok(recorded.has(l[2].id), l[2].id)
  for (const l of sceneOf('blue-ended').lines) if (l[0]) assert.ok(recorded.has(l[2].id))
  assert.equal(crossing('kss-chop').cost, 5)
})

test('waiting is told in words', () => {
  assert.equal(minutes(20), '1 min')
  assert.equal(minutes(600), '10 min')
  assert.equal(minutes(5400), '1 h 30 min')
  assert.equal(minutes(7200), '2 h')
  assert.equal(minutes(7199), '2 h', 'a second short of it is not one hour')
})
