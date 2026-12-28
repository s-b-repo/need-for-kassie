// The KSS side as it is wired into the open city (kss.js): the court door, two lives, the light on the dash, tip-offs and
// the way back, played on a page of straw. And what it asked of others: a docket that counts for less, a light that is not
// used up, a front that is shut, robots that are held, people who walk through a door, a softer ram.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { El, page } from './fakedom.mjs'
import { openStreet } from './streetworld.mjs'
import { load, manifest } from './tiles.mjs'
import { City, Traffic, TILE, flags } from '../public/roam.js'
import { createWanted } from '../public/wanted.js'
import { createCrime, paths } from '../public/crime.js'
import { createInventory } from '../public/inventory.js'
import { modeOf, signal, hold, release } from '../public/signals.js'
import { createUnstick, createRunaway } from '../public/jobkit.js'
import { blueside, createBlueSide, BLUE, BACK, STING, DOOR, SUSPICION, TIPS } from '../public/blueside.js'
import { crooked, LIGHT } from '../public/bluework.js'
import { crossing } from '../public/streetscenes.js'
import { createKssLife } from '../public/kss.js'
import { createHustle } from '../public/hustle.js'
import { frontPage } from '../public/banter.js'

const { sin, cos, hypot, PI } = Math
// Two things a real page has and the one of straw does not.
El.prototype.after ??= function (...list) { const { parent } = this; if (parent) for (const n of list) { n.remove(); n.parent = parent; parent.children.splice(parent.children.indexOf(this) + 1, 0, n) } }
if (!('firstChild' in El.prototype)) Object.defineProperty(El.prototype, 'firstChild', { get() { return this.children[0] ?? null } })
const store = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
const read = (name) => readFileSync(new URL('../public/' + name, import.meta.url), 'utf8')

// ---- the glue on a page of straw ----------------------------------------------------------------------------------------
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n }
async function city({ chapters = 12, cash = 50000, scenes = true, x = 5191, z = 22585, before } = {}) {
  const leave = page(), storage = store()
  storage.setItem('need-for-kassie:career:2', String(chapters))
  blueside.reset()
  before?.()
  const w = await openStreet({ x, z, storage }), { h } = w
  const parts = {}, part = (id) => { if (!parts[id]) { parts[id] = el('div'); parts[id].id = 'rw-' + id; parts[id].append(el('b')); document.body.append(parts[id]) } return parts[id] }
  Object.assign(w, { texts: [], scenes: [], fines: [], stars: 0, honours: [], counted: [], panel: null, passed: 0, boards: 0, leave: () => leave.leave() })
  const wallet = { cash, awards: new Set(), paid: (id) => wallet.awards.has(id), spend(n) { if (n > wallet.cash) return false; wallet.cash -= n; return true }, earn(n) { wallet.cash += n }, award(id, n) { if (wallet.awards.has(id)) return false; wallet.awards.add(id); wallet.cash += n; return true } }
  const button = (text, fn, cls = '') => { const b = el('button', cls, text); b.onclick = fn; return b }
  part('panel').hidden = true
  Object.assign(h, {
    wallet, el, button, $: part, docket: createWanted(storage), crime: createCrime(storage), tools: { cloned: -1 }, escort: { clear: null, siren: '' }, mesh: new THREE.Group(), body: { height: 1.4 }, night: 0,
    scene: new THREE.Scene(), nightOut: { inv: createInventory(storage) }, stage: { rating: 'mild' }, hud: { goal: part('goal') }, netSquad: null, bust: null,
    setHidden: (k, n, v) => { n.hidden = v }, setCls: (k, n, v) => { n.className = v }, setText: (k, n, v) => { n.textContent = v }, chip: (a, b) => a + ': ' + b, cue() {}, netNews() {},
    cards: { honour: (title, sub) => w.honours.push(title + ' / ' + sub) }, quiet: () => !h.job && h.chase.heat <= 0 && part('panel').hidden,
    cases: { text: (from, body, replies, cb) => { w.texts.push({ from, body, replies, cb, open: !!replies }); return w.texts.length }, close: (id) => { w.texts[id - 1].open = false } },
    playScene(what, o = {}) { w.scenes.push({ what, ...o }); return scenes },
    panel(title, body) { const p = part('panel'); p.hidden = false; p.replaceChildren(el('h2', '', title), ...body); w.panel = title }, closePanel() { part('panel').hidden = true; w.panel = null }, jobBoard() { w.boards++; h.closePanel() },
    fine(n, label) { const paid = Math.min(n, wallet.cash); wallet.cash -= paid; w.fines.push([paid, label]); return paid },
    raiseChase(n) { w.stars = n; h.chase.heat = n }, passTime(n) { w.passed += n }, hustleOnly: (kind) => w.counted.push(kind),
  })
  h.pay = (n, label, from) => { wallet.earn(n); w.paid.push({ n, label, from }) }
  w.kss = createKssLife(h)
  w.go = (seconds, dt = 0.25) => { for (let t = 0; t < seconds; t += dt) { w.clock += dt; w.kss.frame(dt) } }
  w.press = (words) => { const b = part('panel').querySelectorAll('button').find((x) => x.textContent.includes(words)); assert.ok(b, words + ' is on the panel: ' + part('panel').textContent); assert.ok(!b.disabled, words + ' can be pressed'); b.click() }
  w.scene = (n = -1) => w.scenes.at(n)
  w.chip = document.body.querySelector('#rw-bluelight')
  return w
}
const only = (rows) => rows.flatMap((s) => s.rows).filter((r) => r instanceof El && r.tagName === 'BUTTON')

test('a big bust ends in court: the offer, yes, and the docket is closed', async () => {
  const w = await city()
  const { h, kss } = w
  try {
    h.docket.note('escaped', { peak: 8 })
    for (let k = 0; k < 9 && h.docket.level < 2; k++) h.docket.note('escaped', { peak: 8 })
    assert.ok(h.docket.level >= 2)
    assert.equal(kss.caught({ peak: 3.2 }), false, 'four stars and a clean enough name: the roadside, as ever')
    assert.equal(kss.caught({ peak: 4.4 }), true, 'five stars: she keeps him')
    assert.equal(w.scene().wait, 1500)
    assert.ok(Array.isArray(w.scene().what) && w.scene().what.length === 4, 'cell, hearing, recess, offer')
    assert.equal(kss.caught({ peak: 8 }), false, 'nobody is kept twice for one night')
    w.scene().done(true)
    assert.ok(w.passed > 0 && w.passed <= 24, 'it is the morning after')
    assert.equal(w.panel, 'The deal')
    w.press('In')
    assert.ok(blueside.joined && w.panel === null)
    assert.equal(h.docket.level, 0, 'the docket is closed')
    assert.equal(w.fines.length, 0, 'it costs nothing')
    assert.match(w.honours.at(-1), /You drive for the KSS/)
    assert.ok(h.tools.blue && h.docket.scale === BLUE.ranks[0].perks.docket)
    assert.ok(createBlueSide(h.storage) && blueside.cases === 1)
    assert.equal(kss.caught({ peak: 8 }), false, 'somebody on the payroll is not brought before the magistrate')
    // Her text, and Monday morning in her office, once.
    w.go(8)
    assert.equal(w.texts.length, 1)
    assert.equal(w.scene().what, 'blue-monday')
    w.scene().done(true)
    w.go(20)
    assert.equal(w.texts.length, 1)
  } finally { w.leave() }
})

test('refusing costs, is remembered, and the offer comes back after five busts without it', async () => {
  const w = await city()
  const { h, kss } = w
  try {
    assert.ok(kss.caught({ peak: 5 }))
    w.scene().done(true)
    w.press('Not tonight')
    assert.deepEqual(w.fines, [[DOOR.refused, 'KSS  •  before the magistrate']])
    assert.ok(!blueside.joined && blueside.refused === 1)
    for (let k = 1; k <= DOOR.busts; k++) assert.equal(kss.caught({ peak: 5 }), false, 'bust ' + k + ' after it')
    assert.ok(kss.caught({ peak: 5 }), 'she asks again')
    // The panel closed without a word is not an answer: the same offer comes as a text, and waits two minutes.
    w.scene().done(true)
    h.closePanel()
    w.go(1)
    const letter = w.texts.at(-1)
    assert.deepEqual(letter.replies.map((r) => r.text), ['In', 'Not tonight'])
    letter.cb('in')
    assert.ok(blueside.joined && !letter.open)
  } finally { w.leave() }
})

test('where no scene can play it is a text, and no answer is an answer after two minutes', async () => {
  const w = await city({ scenes: false })
  try {
    assert.ok(w.kss.caught({ peak: 5 }))
    assert.equal(w.panel, null)
    assert.equal(w.texts.length, 1)
    assert.ok(w.passed > 0)
    w.go(118)
    assert.equal(w.fines.length, 0)
    w.go(6)
    assert.equal(w.fines[0][0], DOOR.refused)
    assert.ok(!w.texts[0].open && blueside.refused === 1)
  } finally { w.leave() }
})

test('nobody is offered anything before the first chapter, and a poor man pays what he has', async () => {
  const w = await city({ chapters: 0 })
  try { assert.equal(w.kss.caught({ peak: 8 }), false) } finally { w.leave() }
  const poor = await city({ cash: 1200, scenes: false })
  try {
    poor.kss.caught({ peak: 6 })
    poor.texts[0].cb('no')
    assert.equal(poor.fines[0][0], 1200)
    assert.equal(poor.h.wallet.cash, 0)
  } finally { poor.leave() }
})

const CREW = { id: 'job-x', name: 'Night load', heat: 2, category: 'crime' }, NET = { id: 'net-x', name: 'A run', network: 'copper', police: false }
test('the first crew job on the payroll is asked about, with what it costs; after that only the last one is', async () => {
  const w = await city({ before: () => blueside.join() })
  const { h, kss } = w
  try {
    let went = 0
    const go = () => { went++ }
    assert.equal(kss.hold({ id: 'taxi', name: 'Taxi' }, go), false, 'honest work is nobody’s business')
    assert.equal(kss.hold(CREW, go), true)
    assert.equal(w.panel, 'Two lives')
    assert.match(h.$('panel').textContent, new RegExp('Suspicion \\+' + SUSPICION.crew + ', to ' + SUSPICION.crew + ' of 100'))
    w.press('Leave it')
    assert.ok(went === 0 && w.boards === 1)
    assert.equal(kss.hold(CREW, go), false, 'he knows now')
    // A minute or so of driving wears a point off again.
    const is = (n) => assert.ok(Math.abs(blueside.suspicion - n) <= 2.5, blueside.suspicion + ' instead of ' + n)
    const drive = (job, won = true, secs = 40) => { h.begin(job, {}); kss.began(h.job); w.go(secs); const done = h.job; h.end(won); kss.ended({ job: done, won, why: '', paid: 100 }) }
    drive(CREW)
    is(SUSPICION.crew)
    drive(NET)
    is(SUSPICION.crew + SUSPICION.network)
    // Given up at the first corner: nobody heard of it.
    drive(CREW, false, 10)
    is(SUSPICION.crew + SUSPICION.network)
    // Plates off somebody else’s car halve it.
    h.tools.cloned = w.clock + 1000
    drive(CREW)
    is(SUSPICION.crew * 1.5 + SUSPICION.network)
    h.tools.cloned = -1
    for (let k = 0; k < 9 && blueside.suspicion < 60; k++) drive(CREW)
    assert.equal(w.scenes.at(-1).what, 'blue-warning', 'at sixty she says something')
    while (blueside.suspicion + SUSPICION.crew < 100) drive(CREW)
    assert.equal(kss.hold(CREW, go), true, 'the one that ends it is asked about again')
    assert.match(h.$('panel').textContent, /It ends the deal: 4 stars and up to/)
    w.press('Take it anyway')
    assert.equal(went, 1)
    drive(CREW)
    assert.ok(!blueside.joined && blueside.ended && w.stars === STING.stars)
    assert.deepEqual(w.fines, [[STING.fine, 'KSS  •  the deal is off']])
    assert.equal(h.docket.scale, 1, 'and nobody makes calls for him any more')
  } finally { w.leave() }
})

test('the way back opens after the time is served, at its price, with the rank kept', async () => {
  const w = await city({ cash: 60000, before: () => { blueside.join(); for (let k = 0; k < 6; k++) blueside.done('kss-ride') } })
  const { h, kss } = w
  try {
    while (blueside.joined) blueside.suspect('seen', { played: h.played })
    const at = () => { const s = kss.jobs({ tab: 'kss', tags: () => el('div'), button: h.button }); return only(s)[0] }
    assert.ok(at().disabled, at().textContent)
    assert.match(at().textContent, /R25000/)
    w.clock += BACK.sting.wait + 1
    w.go(8)
    assert.equal(w.texts.length, 1, 'she lets him know, once')
    assert.ok(!at().disabled)
    at().click()
    assert.ok(blueside.joined && blueside.rank() === 2 && h.wallet.cash === 60000 - BACK.sting.price)
    assert.ok(h.nightOut.inv.count('bluelight') || (w.go(1), h.nightOut.inv.count('bluelight')), 'with a new light for the dash')
  } finally { w.leave() }
})

test('a rank: its bonus once, its scene, its light; the light clears the road and charges', async () => {
  const w = await city({ before: () => { blueside.join(); for (let k = 0; k < 4; k++) blueside.done('kss-ride') } })
  const { h, kss } = w
  try {
    w.go(1)
    assert.ok(w.chip.hidden, 'nothing to show before he has one')
    assert.equal(kss.toggle(), true, 'the key is his, and says what is missing')
    assert.match(w.said.at(-1), /Pursuit driver/)
    const job = { id: 'kss-stop', name: 'Runner stop', police: true, pay: 1000 }
    kss.tune('pay', 1000, job)
    assert.deepEqual(job.rows, [['KSS', 'Pursuit driver'], ['Bonus for the rank', '+' + h.money(BLUE.ranks[2].bonus)]], 'the card with the pay names both')
    kss.ended({ job, won: true, why: '', paid: 1000 })
    assert.equal(blueside.rank(), 2)
    assert.equal(h.wallet.cash, 50000 + BLUE.ranks[1].bonus + BLUE.ranks[2].bonus)
    assert.deepEqual(w.counted, ['kss-job'], 'and the paper has something to wonder about')
    // The rank has its turn when that card has gone, then the light, then the scene.
    w.go(3)
    assert.ok(!w.honours.length && !h.nightOut.inv.count('bluelight'))
    w.go(4)
    assert.ok(w.honours.at(-1).startsWith('Pursuit driver') && w.said.some((s) => /Your pay is ×1.3 .*radio is yours/.test(s)), w.said.join(' / '))
    assert.ok(w.scenes.find((s) => s.what.id === 'blue-rank-2').wait > 10000)
    assert.equal(h.nightOut.inv.count('bluelight'), 1)
    assert.ok(!w.chip.hidden && w.chip.className === 'ready' && w.chip.textContent.startsWith('['))
    const { standing } = h.nets.list.find((n) => n.id === h.nets.turfAt(h.car.x, h.car.z)) ?? h.nets.list[0]
    assert.ok(kss.key({ code: 'BracketLeft' }) && kss.item('plates') === false)
    w.go(0.5)
    assert.ok(h.escort.clear.x === h.car.x && h.escort.siren === 'patrol')
    assert.ok(h.nets.list.some((n) => n.standing === standing - 3), 'nobody sent him, and that is noticed')
    assert.match(w.chip.textContent, /Blue light {2}4\d s/)
    w.go(LIGHT.on)
    assert.ok(!h.escort.clear && !h.escort.siren && w.chip.className === 'cool')
    kss.toggle()
    assert.match(w.said.at(-1), /charging/)
    w.go(LIGHT.wait)
    assert.equal(w.chip.className, 'ready')
    kss.dispose()
    assert.ok(!document.body.querySelector('#rw-bluelight') && h.docket.scale === 1 && !h.escort.clear)
  } finally { w.leave() }
})

test('with stars on him there is no work, and what the rank gives is given', async () => {
  const w = await city({ before: () => { blueside.join(); for (let k = 0; k < 2; k++) blueside.done('kss-ride') } })
  const { h, kss } = w
  try {
    assert.equal(kss.tune('scanner', false), true)
    blueside.listen(false)
    assert.equal(kss.tune('scanner', false), false)
    assert.equal(kss.tune('grace', 2), 2 * BLUE.ranks[1].perks.chase)
    assert.equal(kss.tune('fuel', 2), undefined)
    h.chase.heat = 2
    kss.take('kss-ride')
    assert.match(w.said.at(-1), /Not with stars on you/)
    assert.ok(!h.job && !w.scenes.length)
    const sections = kss.jobs({ tab: 'kss', tags: () => el('div'), button: h.button }), work = sections.find((s) => s.title === 'Work').rows
    assert.match(sections[0].rows.map((r) => r.textContent).join(' '), /Not with stars on you/)
    assert.equal(work.length, 10)
    assert.equal(work.filter((b) => !b.disabled).length, 4)
    assert.match(work[4].textContent, /The KSS gives this to a Pursuit driver/)
    assert.equal(kss.jobs({ tab: 'All', tags: () => el('div'), button: h.button })[0].rows.length, 1)
    h.chase.heat = 0
    kss.take('kss-ride')
    assert.equal(w.scene().what, 'brief-kss-ride', 'the first time there is a briefing')
    kss.take('kss-ride')
    assert.equal(w.scenes.length, 1, 'and only one')
  } finally { w.leave() }
})

test('the board: what she needs now is first and pays more, and a boss who was caught stays with his lawyer', async () => {
  const w = await city({ before: () => { blueside.join(); for (let k = 0; k < 20; k++) blueside.done('kss-ride') } })
  const { h, kss } = w
  try {
    const work = () => kss.jobs({ tab: 'kss', tags: (list) => { const n = el('div'); n.append(...list.filter(Boolean).map((t) => el('span', '', t[1] + ' | '))); return n }, button: h.button }).find((s) => s.title === 'Work').rows
    const row = (words) => work().find((r) => r.textContent.includes(words))
    assert.match(work()[0].textContent, /Needed now {2}\+25%/)
    assert.equal(work().filter((r) => /Needed now/.test(r.textContent)).length, 1)
    assert.match(row('Raid ride').textContent, /Done 20×/)
    // The bag has been stopped: the next one takes its time.
    const won = (id, against) => kss.ended({ job: { id, police: true, pay: 100, against }, won: true, why: '', paid: 100 })
    won('kss-ledger', 'ledger')
    assert.ok(row('Counting-house car').disabled && /The next bag moves after 20 min of driving/.test(row('Counting-house car').textContent))
    kss.take('kss-ledger')
    assert.ok(!h.job && !w.scenes.some((s) => s.what === 'brief-kss-ledger'))
    // One boss after the other: the row says whose car it is.
    const names = new Set()
    for (const n of h.nets.list) {
      const b = row('The boss car'), name = h.nets.list.find((x) => b.textContent.includes('Hurts ' + h.NET[x.id].name))
      assert.ok(!b.disabled && name && !names.has(name.id), b.textContent)
      names.add(name.id)
      won('kss-boss', name.id)
    }
    assert.ok(row('The boss car').disabled && /first one is out after 40 min/.test(row('The boss car').textContent))
    w.clock += 2401
    assert.ok(!row('The boss car').disabled && !row('Counting-house car').disabled)
    assert.match(kss.papers()[0].body().map((n) => n.textContent).join(' '), new RegExp('Done so far: .*Raid ride 20.*The boss car ' + h.nets.list.length))
  } finally { w.leave() }
})

test('a tip-off is money now and a question later', async () => {
  const w = await city({ before: () => blueside.join() })
  const { h, kss } = w
  try {
    const sell = () => only(kss.jobs({ tab: 'kss', tags: () => el('div'), button: h.button })).at(-1)
    sell().click()
    assert.deepEqual(w.paid.map((p) => [p.n, p.from]), [[TIPS.pay[0], 'crews']])
    assert.equal(blueside.suspicion, SUSPICION.tip)
    assert.ok(sell().disabled)
    w.clock += TIPS.wait + 1
    assert.ok(!sell().disabled)
  } finally { w.leave() }
})

test('the crew he also works for finds out who drove', async () => {
  const w = await city({ before: () => { blueside.join(); for (let k = 0; k < 9; k++) blueside.done('kss-ride') } })
  const { h, kss } = w
  try {
    const { path, cost, scene } = crossing('kss-chop'), other = crossing('kss-ledger').path, jobs = paths[path].ranks[2].jobs + 1
    for (let k = 0; k < jobs; k++) h.crime.done(path)
    const raid = (id) => kss.ended({ job: { id, police: true, pay: 100 }, won: true, why: '', paid: 100 })
    raid('kss-chop')
    assert.equal(h.crime.jobs(path), jobs - cost)
    assert.equal(w.scenes.filter((s) => s.what === scene).length, 1)
    assert.ok(w.said.some((s) => /know who drove that/.test(s)))
    w.scenes.find((s) => s.what === scene).done(true)
    raid('kss-chop')
    assert.equal(w.scenes.filter((s) => s.what === scene).length, 1, 'that scene plays once')
    // Nobody can lose what he never had.
    raid('kss-ledger')
    assert.equal(h.crime.jobs(other), 0)
  } finally { w.leave() }
})

test('three failures on probation and the deal is off, with a warning before the last', async () => {
  const w = await city({ before: () => blueside.join() })
  try {
    const fail = () => w.kss.ended({ job: { id: 'kss-ride', police: true }, won: false, why: 'Out of time', paid: 0 })
    fail()
    assert.match(w.said.at(-1), /1 of 3/)
    fail()
    assert.match(w.said.at(-1), /One more and the deal is off/)
    fail()
    assert.ok(blueside.ended && w.scene().what === 'blue-ended' && w.stars === 0 && w.fines.length === 1)
  } finally { w.leave() }
})

test('the Daily Gogga does not know who it was, and says so', () => {
  const hustle = createHustle(store())
  hustle.event('kss-job')
  const one = frontPage(hustle.stats, { rng: () => 0, car: 'Kairo R7' })
  assert.deepEqual([one.headline, one.sub], ['MYSTERY DRIVER HELPS KSS', 'Nobody saw a face. Everybody saw the KAIRO R7.'])
  hustle.event('kss-job'); hustle.event('kss-job')
  const three = frontPage(hustle.stats, { rng: () => 0 })
  assert.match(three.headline, /WILL NOT NAME/)
  assert.match(three.sub, /3 jobs/)
  // A bust with six stars is still the bigger story, and the driver is on the same page.
  const both = frontPage({ ...hustle.stats, busted: true, peakStars: 6 }, { rng: () => 0 })
  assert.match(both.headline, /6-STAR MENACE/)
  assert.ok(both.stories.some((s) => /KSS/.test(s)))
  for (const p of [one, three, both]) assert.doesNotMatch(p.headline + p.sub + p.stories.join(''), /[{}]|Maseko|Sbu/)
})

test('it is the story’s own deal, and its work is clean', () => {
  const glue = read('kss.js'), world = read('world.js')
  assert.match(glue, /import \{ blueside,[^}]*\} from '\.\/blueside\.js'/, 'the one the court of the story writes to')
  assert.doesNotMatch(glue, /createBlueSide/)
  assert.match(world, /!job\?\.police/, 'a job for the KSS is exempt from what the KSS does')
  assert.doesNotMatch(read('kssjobs.js'), /docket|offence\(/, 'and puts nothing on his docket')
  for (const [def, path, kind] of [[{ heat: 2 }, null, 'crew'], [{}, 'gate', 'crew'], [{ network: 'copper' }, null, 'network'], [{ load: {} }, null, 'network'], [{ police: true, heat: 3 }, null, null], [{ story: {}, heat: 3 }, null, null], [{ racers: 3, heat: 1 }, 'gate', null], [{}, null, null], [null, null, null]]) assert.equal(crooked(def, path), kind)
})

// ---- what others were asked to be able to do -----------------------------------------------------------------------------
test('somebody the KSS pays gets less on his docket, but not for shooting', () => {
  const full = createWanted(store()), less = createWanted(store())
  less.scale = 0.4
  assert.equal(full.note('escaped', { peak: 5 }).gained, 30)
  assert.equal(less.note('escaped', { peak: 5 }).gained, 12)
  assert.deepEqual(less.charges, full.charges, 'what he did is written down all the same')
  const a = full.points, b = less.points
  for (let t = 0; t < 10; t += 0.1) { full.tick(0.1, { heat: 4, seen: true }); less.tick(0.1, { heat: 4, seen: true }) }
  assert.ok(Math.abs((less.points - b) / (full.points - a) - 0.4) < 0.01)
  const [p, q] = [createWanted(store()), Object.assign(createWanted(store()), { scale: 0.4 })].map((d) => d.note('shot-person', {}).gained)
  assert.equal(p, q)
})

test('the light is signed out in his name: it is never used up, and only for the KSS', () => {
  const inv = createInventory(store())
  inv.add('bluelight', 1, 2)
  inv.add('gumtyres', 1, 2)
  assert.equal(inv.use('bluelight', { blue: false })?.ok ?? false, false)
  const r = inv.use('bluelight', { blue: true })
  assert.equal(r?.event, 'bluelight', JSON.stringify(r))
  assert.equal(inv.count('bluelight'), 1)
})

test('a front the KSS was at is shut for a while and on everybody’s map; a blue light costs a little', async () => {
  const w = await openStreet({ x: 5191, z: 22585 }), { nets } = w.h, front = nets.list.flatMap((n) => n.fronts).find((f) => f.id === 'silk-0')
  assert.ok(!front.raided && nets.raid('silk-0'))
  const now = () => nets.list.flatMap((n) => n.fronts).find((f) => f.id === 'silk-0')
  assert.ok(now().raided && now().known)
  assert.equal(nets.raid('nobody'), false)
  const silk = () => nets.list.find((n) => n.id === 'silk'), was = silk().standing, held = silk().influence
  nets.note('light', { network: 'silk' })
  assert.equal(silk().standing, was - 3)
  assert.equal(silk().influence, held)
  nets.note('raid', { network: 'silk' })
  assert.equal(silk().standing, was - 11)
  assert.ok(silk().influence < held)
})

test('a blue light behind them: whoever is in front keeps left and slows down, the others drive on', async () => {
  const w = await openStreet({ x: 5191, z: 22585 })
  const e = [...w.h.city.nodes.values()].flatMap((n) => n.edges).filter((q) => q.len > 225 && !q.dead && q.kind >= 2 && q.kind <= 6 && !(q.flags & flags.oneway)).sort((a, b) => b.width - a.width)[0]
  assert.ok(e, 'a wide street with two ways')
  const t = new Traffic(w.h.city, 3), far = { x: 1e5, z: 1e5, y: 0, speed: 0 }
  t.n = 3
  t.place(0, e, 1, 70); t.place(1, e, 1, 200); t.place(2, e, -1, 90)
  for (const i of [0, 1, 2]) { t.kind[i] = 0; t.v[i] = 13; t.pace[i] = 1; t.lane[i] = 0; t.off[i] = t.offset(e, 0) }
  const was = [...t.off], me = { x: t.x[0] - sin(t.h[0]) * 40, z: t.z[0] + cos(t.h[0]) * 40 }
  t.yieldTo = { ...me, h: t.h[0], reach: LIGHT.reach }
  for (let k = 0; k < 60 * 2.5; k++) t.update(1 / 60, far)
  assert.ok(t.off[0] > was[0] + 0.8 && t.off[0] <= e.width / 2 - 1.1, 'to the kerb: ' + was[0] + ' → ' + t.off[0] + ' of ' + e.width / 2)
  assert.ok(t.v[0] < 8, 'and slowly: ' + t.v[0])
  assert.ok(Math.abs(t.off[1] - was[1]) < 0.3 && Math.abs(t.off[2] - was[2]) < 0.3 && t.v[1] > 9 && t.v[2] > 9, [...t.off, ...t.v].join())
  // Dark again: back to his lane, and on.
  t.yieldTo = null
  for (let k = 0; k < 60 * 5 && t.edge[0] === e; k++) t.update(1 / 60, far)
  assert.ok(t.edge[0] !== e || Math.abs(t.off[0] - was[0]) < 0.3)
})

test('robots that are held are green for him and red across, dead ones too, and forget it', () => {
  const c = new City()
  load(c, Math.floor(3940 / TILE), Math.floor(-22544 / TILE), 1)
  const node = [...c.nodes.values()].find((n) => n.signal && hypot(3950 - n.x, 22628 - n.z) < 1)
  assert.equal(modeOf(node), 'dark')
  hold(node, 0.3, 12)
  assert.equal(modeOf(node), 'live')
  assert.equal(signal(node, 0.3, 0), 'green')
  assert.equal(signal(node, 0.3 + PI, 5), 'green', 'from the other side as well')
  assert.equal(signal(node, 0.3 + PI / 2, 0), 'red')
  release(11)
  assert.equal(modeOf(node), 'live')
  release(12)
  assert.equal(modeOf(node), 'dark')
  hold(node, 0, 99)
  release()
  assert.equal(modeOf(node), 'dark', 'nothing is held after the job')
})

test('somebody sent through a door is gone; somebody sent elsewhere turns round', async () => {
  const w = await openStreet({ x: 5191, z: 22585 }), { walkers, city: c } = w.h, r = c.nearestRoad(5191, 22585, 200, (e) => e.kind < 8 && e.len > 60)
  w.move(r.x + cos(r.h) * 14, r.z + sin(r.h) * 14, r.h)
  const at = (along, side = 1) => ({ x: r.x + sin(r.h) * along - cos(r.h) * (r.e.width / 2 + 1) * side, z: r.z - cos(r.h) * along - sin(r.h) * (r.e.width / 2 + 1) * side })
  const officer = walkers.send(r.e, [at(0), at(8)], { leaves: true }), stays = walkers.send(r.e, [at(-3), at(-9)], {}), on = (p) => (p.x - r.x) * sin(r.h) - (p.z - r.z) * cos(r.h)
  const go = (secs) => { for (let t = 0; t < secs; t += 1 / 30) w.tick(1 / 30) }
  go(2)
  assert.ok(!officer.gone && on(officer) > 0.8, 'he is on his way')
  const was = on(officer)
  walkers.redirect(officer, [at(-2)], true)
  go(1)
  assert.ok(on(officer) < was, 'back the way he came')
  go(14)
  assert.ok(officer.gone && !stays.gone)
  assert.doesNotThrow(() => walkers.redirect(officer, [at(0)]))
})

test('ramming somebody who has to be stopped costs a quarter of a crash, and he gets loose from walls', async () => {
  const hit = async (soft) => {
    const w = await openStreet({ x: 5191, z: 22585 }), { h } = w
    h.actors.add({ id: 'one', vehicle: 1, x: h.car.x + sin(h.car.h) * 5, z: h.car.z - cos(h.car.h) * 5, h: h.car.h, mode: 'stand', soft })
    w.move(h.car.x, h.car.z, h.car.h, 16)
    for (let t = 0; t < 0.5; t += 1 / 60) { h.car.x += h.car.vx / 60; h.car.z += h.car.vz / 60; w.tick() }
    return h.car.damage
  }
  const crash = await hit(0), ram = await hit(0.75)
  assert.ok(crash > 0.01 && Math.abs(ram / crash - 0.25) < 0.05, crash + ' ' + ram)
  // Nose against a tree: after a second and a half he backs out for one, and turns past it.
  const stuck = createUnstick(() => 0.9), i = { gas: 1, brake: 0, dir: 0, hand: false }, c = { speed: 0 }
  let t = 0, backed = 0
  for (; t < 4; t += 0.05) { Object.assign(i, { gas: 1, brake: 0, dir: 0 }); if (stuck(0.05, c, i)) { backed += 0.05; assert.ok(i.brake === 1 && !i.gas && Math.abs(i.dir) === 1) } else if (backed) { assert.ok(i.dir !== 0, 'round it'); break } }
  assert.ok(t > 2.4 && t < 2.8 && Math.abs(backed - 1.2) < 0.1)
})

test('somebody in flight who ends up in a garden finds the street again, and gives up when told', async () => {
  const at = manifest.places.find((p) => p[0] === 'Parkhurst'), w = await openStreet({ x: at[2], z: -at[3] }), { h } = w
  // A bit of open ground beside a street, with nothing between.
  let r = null, out = 0
  for (const e of h.city.edges) {
    if (r || e.kind > 7 || e.kind < 3 || e.len < 80) continue
    const i = 2 * Math.floor(e.pts.length / 4), q = h.city.nearestRoad(e.pts[i], e.pts[i + 1], 60, (o) => o === e), far = q && q.e.width / 2 + 9
    const x = q && q.x + cos(q.h) * far, z = q && q.z + sin(q.h) * far, near = q && h.city.nearestRoad(x, z, 120, (o) => o.kind < 8)
    if (q && near.d - near.e.width / 2 > 7 && [3, 5, 7, 9, 11].every((d) => [-6, 0, 6, 12].every((s) => !h.city.inBuilding(q.x + cos(q.h) * (q.e.width / 2 + d) + sin(q.h) * s, q.z + sin(q.h) * (q.e.width / 2 + d) - cos(q.h) * s)))) { r = q; out = far }
  }
  assert.ok(r, 'there is such a place')
  w.move(r.x - sin(r.h) * 60, r.z + cos(r.h) * 60, r.h)
  const run = createRunaway(h, { id: 'garden', name: 'Him', vehicle: 1, x: r.x + cos(r.h) * out, z: r.z + sin(r.h) * out, h: r.h })
  let t = 0
  const off = () => { const q = h.city.nearestRoad(run.car.x, run.car.z, 120, (e) => e.kind < 8); return q.d - q.e.width / 2 }
  assert.ok(off() > 5)
  for (; t < 25 && off() > 0; t += 1 / 60) w.tick()
  assert.ok(t < 25, 'still ' + off().toFixed(1) + ' m off the street')
  run.stop()
  for (let k = 0; k < 600; k++) w.tick()
  assert.ok(run.down && run.car.speed < 0.5 && run.hits === 0)
  run.remove()
  assert.equal(h.actors.list.length, 0)
})
