// Races from the job board to the results (public/raceday.js), in free roam in miniature (racehost.mjs): the panel before
// a start, what every way of racing does on the road, what is paid and what is remembered.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { page } from './fakedom.mjs'
import { roam, store } from './racehost.mjs'
import { sprints } from '../public/sprints.js'
import { indexOf } from '../public/raceclass.js'
import { rivals as crews } from '../public/rivals.js'

const stage = page()
test.after(() => stage.leave())
const clean = (t) => assert.doesNotMatch(t.text, /undefined|NaN|null|Infinity|\[object/, t.title + ': ' + t.text.slice(0, 300))
const course = (id) => sprints.find((c) => c.id === id)
async function ask(t, id, more = {}) {
  t.h.races.open(course(id), { city: true, ...more })
  await t.settle()
  clean(t)
}

test('the panel says the course, the medals and what every place pays, and changes with every choice', async () => {
  const t = roam()
  await ask(t, 'jozi-gold')
  assert.equal(t.title, course('jozi-gold').name)
  assert.match(t.text, /You have not raced here yet/)
  assert.match(t.text, /1:38\.2R300/, 'the time and the money of a bronze medal')
  const pro = /1st(R[\d ]+)2nd/.exec(t.text)[1]
  assert.equal(pro, 'R4 500', 'the Pro purse for a win')
  await t.press('5')
  assert.match(t.text, /Two stars, \+50%/)
  assert.equal(/1st(R[\d ]+)2nd/.exec(t.text)[1], 'R6 750', 'half as much again with heat')
  await t.press('5')
  await t.press('1')
  assert.equal(/1st(R[\d ]+)2nd/.exec(t.text)[1], 'R3 600', 'Street pays four fifths')
  assert.ok(t.find('3').disabled && t.find('4').disabled, 'Expert and Kasi legend have to be won first')
  clean(t)
})

test('a race won: the purse, a medal, the splits against the best next time, and a panel with all of it', async () => {
  const t = roam(), had = t.h.wallet.cash
  await ask(t, 'jozi-gold')
  await t.press('2')
  await t.press('R')
  const job = t.drive({ me: 100 })
  assert.equal(job.place, 1)
  assert.equal(t.h.races.book.course('jozi-gold').wins, 1)
  assert.equal(t.h.wallet.cash, had + 4500 + t.calls.pay.filter(([l]) => /medal/.test(l)).reduce((n, [, x]) => n + x, 0))
  assert.deepEqual(t.calls.noted.map(([id]) => id), ['race-won'])
  t.wait()
  assert.equal(t.title, 'You won')
  assert.match(t.text, /How they came home/)
  assert.match(t.text, /What it paid/)
  assert.match(t.text, /Your first time here/)
  clean(t)
  // Again, slower to the first gate and quicker over the line: red, then green.
  await t.press('R')
  assert.ok(t.h.job, 'race again starts at once')
  const live = t.h.hud.goal.querySelector('#rc-live'), seen = []
  t.drive({ me: 92, gate: () => { t.h.races.frame(0.3); seen.push(live.textContent + '/' + live.className) } })
  assert.match(seen[0], /Gate 1 of/)
  assert.match(seen.at(-1), /−\d+\.\d s\/good/, 'the split against the best, in green')
  t.wait()
  assert.match(t.text, /That is the new one/)
  clean(t)
})

test('a race that was given up is a retirement, and leaves no panel', async () => {
  const t = roam()
  await ask(t, 'jozi-gold')
  await t.press('R')
  t.drive({ until: 900 })
  t.h.end(false, 'Job abandoned')
  t.wait()
  assert.equal(t.box.hidden, true)
  assert.equal(t.h.races.book.recent()[0].why, 'Given up')
  assert.equal(t.h.races.book.course('jozi-gold').wins, 0)
})

test('left before GO, a race is no retirement and a stake is given back', async () => {
  const t = roam(), book = () => t.h.races.book, row = () => t.h.races.menu({ go: (label, key, fn) => t.h.button(label, fn) })[0]?.rows[0]
  await ask(t, 'jozi-gold')
  await t.press('R')
  t.drive()
  t.wait()
  assert.equal(book().streak, 1)
  await t.press('R')
  row().onclick()
  await t.settle()
  assert.ok(t.h.job.time < 0)
  t.h.end(false, 'Job abandoned')
  assert.deepEqual([book().streak, book().course('jozi-gold').runs, book().recent().length], [1, 1, 1])
  await ask(t, 'jozi-gold')
  await t.press('0')
  const cash = t.h.wallet.cash
  await t.press('R')
  assert.ok(t.h.wallet.cash < cash)
  t.h.end(false, 'Job abandoned')
  assert.deepEqual([t.h.wallet.cash, book().wagers(t.h.calendar.day), book().streak], [cash, 0, 1])
  t.wait()
  assert.ok(t.box.hidden && !t.calls.asked.length, 'and nobody asks whether to go again')
})

test('started again from the menu, a race is given up and begins once more, but not a wager and not a cup', async () => {
  const t = roam(), row = () => t.h.races.menu({ go: (label, key, fn) => t.h.button(label, fn) })[0]?.rows[0]
  assert.equal(row(), undefined, 'nothing to start again')
  await ask(t, 'jozi-gold')
  await t.press('R')
  t.drive({ until: 900 })
  const first = t.h.job
  row().onclick()
  await t.settle()
  assert.ok(t.h.job && t.h.job !== first && t.h.job.time < 0)
  assert.equal(t.h.races.book.recent()[0].why, 'Started again')
  t.h.end(false, 'Job abandoned')
  await ask(t, 'jozi-gold')
  await t.press('0')
  await t.press('R')
  assert.equal(row(), undefined, 'the stake is on the table')
})

test('after a wreck somebody asks whether to race again, once the car is back on the road', async () => {
  const t = roam()
  await ask(t, 'jozi-gold')
  await t.press('R')
  t.drive({ until: 900 })
  t.h.end(false, 'Car wrecked')
  t.h.wreck = 5
  t.wait(6)
  assert.equal(t.calls.asked.length, 0, 'not while the tow truck is there')
  t.h.wreck = 0
  t.wait(1)
  assert.match(t.calls.asked[0].text, /Jozi Gold went on without you/)
  assert.match(t.calls.asked[0].options[0].note, /^R4 500 to win$/)
  t.calls.asked[0].options[0].fn()
  await t.settle()
  assert.equal(t.h.job.course.id, 'jozi-gold')
  // Alone against the clock nobody goes on without you.
  t.h.end(false, 'Job abandoned')
  await ask(t, 'jozi-gold')
  await t.press('T')
  await t.press('R')
  t.drive({ until: 900 })
  t.h.end(false, 'Car wrecked')
  t.wait()
  assert.match(t.calls.asked[1].text, /^No time on Jozi Gold like that\. Shall I set the clock again\?$/)
})

test('a first win on Pro opens Expert, and the results say so', async () => {
  const t = roam()
  await ask(t, 'jozi-gold')
  await t.press('R')
  t.drive()
  t.wait()
  assert.match(t.text, /Expert is open here nowR7 200 to win|Expert is open here nowR[\d ]+ to win/)
  await t.press('E')
  assert.equal(t.find('3').getAttribute('aria-pressed'), 'true')
  await t.press('R')
  t.drive()
  t.wait()
  assert.match(t.text, /Kasi legend is open here now/)
  await t.press('R')
  t.drive()
  t.wait()
  assert.doesNotMatch(t.text, /is open here now/, 'only once')
})

test('a damaged car is spoken of before the start, and can be patched up there', async () => {
  const t = roam(), { car, wallet } = t.h
  await ask(t, 'jozi-gold')
  assert.equal(t.find('F'), undefined)
  car.damage = 0.4
  const cash = wallet.cash
  await ask(t, 'jozi-gold')
  assert.match(t.find('F').textContent, /Back-street fix40% damaged  ·  R120/)
  await t.press('F')
  assert.equal(wallet.cash, cash - 120)
  assert.ok(Math.abs(car.damage - 0.05) < 1e-9)
  assert.equal(t.title, 'Jozi Gold')
  assert.equal(t.find('F'), undefined, 'a scratch is not worth a word')
  // The same after a race: the next start is one key away.
  await t.press('R')
  t.drive()
  car.damage = 0.8
  t.wait()
  // One patch between two visits to a workshop.
  assert.match(t.find('F').textContent, /Back-street fix80% damaged  ·  patched, it needs a workshop/)
  assert.equal(t.find('F').disabled, true)
  t.h.others.workshop.patched = false
  await ask(t, 'jozi-gold')
  await t.press('R')
  t.drive()
  car.damage = 0.8
  t.wait()
  const title = t.title, before = wallet.cash
  await t.press('F')
  assert.deepEqual([t.title, wallet.cash, Math.round(car.damage * 100)], [title, before - 120, 45], 'the same page')
  assert.equal(t.find('F').disabled, true)
  assert.ok(t.find('R'), 'and the results are still there')
})

test('a race on Street has few cars about, and a way of racing that needs them brings its own', async () => {
  const t = roam()
  const cars = async (...keys) => {
    await ask(t, 'jozi-gold')
    for (const k of keys) await t.press(k)
    await t.press('R')
    const { traffic, thin, mode, difficulty } = t.h.job
    t.h.end(false, 'Job abandoned')
    return [difficulty, mode, traffic, thin]
  }
  assert.deepEqual(await cars('1'), ['street', 'race', undefined, 0.6])
  assert.deepEqual(await cars('2'), ['pro', 'race', undefined, undefined], 'the clock decides')
  assert.deepEqual(await cars('1', '9'), ['street', 'rush', 1.5, undefined], 'a rush hour is one on any difficulty')
  assert.deepEqual(await cars('2', 'T'), ['pro', 'attack', 0.35, undefined])
})

test('where there is a Street Ladder it says who turns up, and a harder race takes the quickest of more of them', async () => {
  const t = roam(), asked = []
  t.h.others.ladder = {
    field(n, how) { asked.push([n, how.town, how.seed]); return crews(n, how.seed, { level: 0.5 }).map((r, i) => ({ ...r, id: 'one-' + i, name: 'Ladder ' + (i + 1) })) },
  }
  await ask(t, 'jozi-gold')
  assert.match(t.text, /Against Ladder 1 in an? /)
  const [n, town, seed] = asked[0]
  assert.deepEqual([n, town], [3, true])
  assert.ok(asked.every((a) => a[2] === seed), 'the same people every time the panel is drawn')
  await t.press('R')
  assert.deepEqual(t.h.job.racers.map((r) => r.rival.id), ['one-0', 'one-1', 'one-2'], 'and they are on the grid, by name')
  t.drive()
  t.wait()
  await t.press('E')
  assert.equal(asked.at(-1)[0], 6, 'twice as many looked at on Expert')
  await t.press('R')
  assert.equal(t.h.job.racers.length, 3)
})

test('what comes on top after the line is paid, shown and remembered', async () => {
  const t = roam()
  t.h.ending = (job) => { job.pay += 450; (job.rows ??= []).push(['Night purse', '+10 %']) }
  await ask(t, 'jozi-gold')
  await t.press('R')
  t.drive()
  const [last] = t.h.races.book.recent(), medals = t.calls.pay.filter(([label]) => /medal/.test(label)).reduce((sum, [, n]) => sum + n, 0)
  assert.equal(last.paid, 4950 + medals)
  t.wait()
  assert.match(t.text, /Night purse\+10 %/)
  assert.ok(t.text.includes('Paid' + t.h.money(4950 + medals)), t.text.slice(0, 600))
})

test('with the heat off nobody minds the speed and the robots of a race, until there is a chase', () => {
  const world = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8')
  assert.match(world, /const letRace = \(\) => racing\(\) && chase\.heat <= 0/)
  assert.match(world, /if \(!sig\?\.event \|\| job\?\.kind === 'dash' \|\| letRace\(\)\) return/, 'robots and stop signs')
  assert.match(world, /if \(!vip\.draft && !letRace\(\)\) offence\(1, 90\)/, 'speed')
  assert.match(world, /unrest\.zones\.length < 2 && !racing\(\)/, 'and no barricade goes up on the course')
})

test('the ministers on the panel are the ministers on the grid', async () => {
  const t = roam({ level: 1, hour: 22 })
  await ask(t, 'hillbrow', { ministers: true })
  const said = t.text
  clean(t)
  assert.match(said, /Against the (Deputy )?Minister /)
  await t.press('R')
  assert.equal(t.h.job.racers.length, 3)
  for (const r of t.h.job.racers) assert.ok(said.includes('the ' + r.rival.name + ' in a'), r.rival.name)
})

test('what a win against the ministers opens is the course itself, for its own purse', async () => {
  const t = roam({ level: 1, hour: 22 })
  await ask(t, 'hillbrow', { ministers: true })
  await t.press('R')
  t.drive()
  t.wait()
  const [, told] = t.text.match(/Expert is open here now(R[\d ]+) to win/)
  await t.press('E')
  assert.equal(t.title, course('hillbrow').name)
  assert.match(t.text, new RegExp('Expert' + told + ' to win'), 'the panel it opens says the same')
  await t.press('R')
  assert.ok(!t.h.job.ministers && t.h.job.course.purse === course('hillbrow').purse)
})

test('a race against the ministers is not run again in the morning', async () => {
  const t = roam({ level: 1, hour: 4.9 }), menu = () => t.h.races.menu({ go: (label, key, fn) => t.h.button(label, fn) })
  await ask(t, 'hillbrow', { ministers: true })
  await t.press('R')
  assert.equal(menu().length, 1)
  t.h.hour = 5.1
  assert.equal(menu().length, 0)
  t.drive()
  t.wait()
  await t.press('R')
  assert.equal(t.h.job, null)
  assert.ok(t.box.hidden)
  assert.match(t.calls.say.at(-1), /only race after dark/)
})

test('the results take the place of the line that says how it went, and of no other', async () => {
  const t = roam({ level: 1 })
  await ask(t, 'jozi-gold', { difficulty: 'pro' })
  await t.press('R')
  t.drive()
  assert.match(t.h.toasts.text, /^Jozi Gold  \+R/)
  t.wait()
  assert.equal(t.title, 'You won')
  assert.equal(t.h.toasts.text, '')
  await t.press('R')
  t.drive()
  t.h.now += 5
  t.h.toasts.say('Rain is on the way', 9)
  t.wait()
  assert.equal(t.h.toasts.text, 'Rain is on the way')
})

test('the last town course won is said once, and starting again says what it costs', async () => {
  const t = roam({ level: 1 }), row = () => t.h.races.menu({ go: (label, key, fn) => t.h.button(label, fn) })[0].rows[0].textContent
  for (const [i, c] of sprints.entries()) {
    await ask(t, c.id, { difficulty: 'pro' })
    await t.press('R')
    assert.equal(row(), 'Start the race again', 'on the grid nothing is lost yet')
    t.drive({ until: 300 })
    assert.match(row(), i < 2 ? /^Start the race again$/ : new RegExp('ends ' + i + ' wins in a row'))
    t.drive()
    t.wait()
    clean(t)
    const said = /Won every town courseAll 8/.test(t.text)
    assert.equal(said, i === sprints.length - 1, c.id)
  }
  await t.press('R')
  t.drive()
  t.wait()
  assert.doesNotMatch(t.text, /Won every town course/)
})

test('the harder races bring the quickest cars, and ask no more of a bend than their tyres can do', async () => {
  const t = roam({ level: 1 }), means = {}
  for (const d of ['pro', 'expert', 'legend']) {
    await ask(t, 'jozi-gold', { difficulty: d })
    await t.press('R')
    const { racers } = t.h.job, corners = racers.map((r) => r.corner)
    means[d] = racers.reduce((n, r) => n + indexOf(r.rival.build), 0) / racers.length
    assert.ok(corners.every((c, i) => c >= 1 && c <= 1 + Math.max(0, 0.4 * (racers[i].tune.grip - 1)) + 1e-9), d + ': ' + corners)
    if (d === 'pro') assert.deepEqual(corners, [1, 1, 1])
    else assert.ok(Math.max(...corners) > 1, d)
    assert.deepEqual(racers.map((r) => indexOf(r.rival.build)), d === 'pro' ? racers.map((r) => indexOf(r.rival.build)) : racers.map((r) => indexOf(r.rival.build)).sort((a, b) => b - a), 'the quickest in front')
    t.drive()
    t.h.closePanel()
  }
  assert.ok(means.pro + 20 < Math.min(means.expert, means.legend), JSON.stringify(means))
})

test('with the police on the car the results stay away, and wait in the Papers', async () => {
  const t = roam()
  t.h.races.records()
  assert.equal(t.find(/The last race/), undefined)
  await ask(t, 'jozi-gold')
  await t.press('R')
  t.h.chase.heat = 2
  const job = t.drive()
  assert.deepEqual(job.rows.find(([label]) => label === 'All results'), ['All results', 'In the Papers, F10'])
  t.wait()
  assert.equal(t.box.hidden, true)
  t.h.chase.heat = 0
  t.wait()
  assert.equal(t.box.hidden, true, 'not out of the blue, a minute later')
  t.h.races.records()
  await t.press(/The last race/)
  assert.equal(t.title, 'You won')
  assert.doesNotMatch(t.text, /All results/)
  clean(t)
})

test('a wager is put up at GO, pays when won and is gone when lost, three times a day', async () => {
  const t = roam({ cash: 5000 })
  for (const won of [true, false, false]) {
    await ask(t, 'jozi-gold', { mode: 'race' })
    await t.press('0')
    clean(t)
    assert.match(t.text, /If you win\+R/)
    const had = t.h.wallet.cash
    await t.press('R')
    assert.equal(t.h.wallet.cash, had - 500, 'the stake is on the table from the start')
    t.drive({ rivals: [won ? 200 : 50] })
    assert.equal(t.h.wallet.cash - had > 0, won)
    if (!won) assert.equal(t.h.wallet.cash, had - 500)
    t.wait()
  }
  await ask(t, 'jozi-gold')
  assert.ok(t.find('0').disabled, 'no more takers')
  assert.match(t.text, /No more takers today/)
})

test('an eliminator takes the last car at every gate, and ends when one is left', async () => {
  const t = roam()
  await ask(t, 'sandton')
  // What the button says of a gate is what a gate pays, on every difficulty.
  assert.match(t.text, /EliminatorR400 a gate/)
  await t.press('1')
  assert.match(t.text, /EliminatorR320 a gate/)
  await t.press('2')
  await t.press('6')
  await t.press('R')
  const job = t.drive({ me: 100, rivals: [104, 110, 116] })
  assert.equal(job.place, 1)
  assert.equal(job.pay - (t.h.job?.pay ?? 0), job.sums.reduce((n, [, x]) => n + (typeof x === 'number' ? x : 0), 0), 'the lines add up to what was paid')
  assert.match(t.calls.say.join(' '), /is out at gate 2/)
  t.wait()
  assert.match(t.text, /Out\s*at gate 2/i)
  assert.match(t.text, /Your first time here/)
  clean(t)
  // Raced, but never this way: a first of its own.
  await ask(t, 'hillbrow')
  await t.press('R')
  t.drive()
  t.wait()
  await ask(t, 'hillbrow')
  await t.press('6')
  await t.press('R')
  t.drive()
  t.wait()
  assert.match(t.text, /Your first eliminator here/)
  // Last at the second gate: out there, and paid for the gates before.
  await ask(t, 'sandton')
  await t.press('6')
  await t.press('R')
  const lost = t.drive({ me: 130, rivals: [100, 104, 110] })
  assert.equal(lost.placed, 4)
  assert.equal(lost.head, 'Out at gate 2')
})

test('lights out waits for the evening, and the loaded run pays for the glass that is left', async () => {
  const t = roam({ hour: 11 })
  await ask(t, 'hillbrow')
  await t.press('7')
  assert.match(t.text, /half past seven/)
  await t.press('R')
  assert.equal(t.h.hour, 19.5)
  assert.ok(t.h.job.dark && t.calls.grid > 0)
  t.drive()
  t.wait()
  assert.match(t.text, /Lights out/)
  await ask(t, 'hillbrow')
  await t.press('8')
  const full = Number(/1st R?([\d ]+)|1stR([\d ]+)2nd/.exec(t.text)[2].replace(' ', ''))
  await t.press('R')
  t.drive({ until: 600 })
  t.h.car.damage = 0.2
  const job = t.drive()
  assert.ok(job.glass < 1 && job.pay < full, 'broken glass is not paid for')
  t.wait()
  clean(t)
})

test('a time attack has no rivals, keeps its best run as a ghost, and the next one is raced against it', async () => {
  const t = roam()
  await ask(t, 'hillbrow')
  await t.press('T')
  assert.match(t.text, /What to chase/)
  await t.press('R')
  assert.equal(t.h.job.racers.length, 0)
  assert.ok(t.h.job.ghost, 'the pace of a medal, for want of a run of your own')
  t.drive({ me: 95, each: 0.1 })
  assert.ok(Math.abs(t.h.races.ghosts.get('hillbrow').time - 95.1) < 0.02)
  t.wait()
  assert.equal(t.title, 'Over the line')
  assert.match(t.text, /The wall here/)
  clean(t)
  await t.press('R')
  assert.ok(t.h.job.ghost.own, 'your best run, not the pace of a medal')
  const live = t.h.hud.goal.querySelector('#rc-live')
  t.drive({ me: 90, each: 0.1, until: 1800 })
  assert.match(live.textContent, /Against your best−\d/, 'ahead of it')
})

test('the race of the day: the first win pays double, by key and by text, and the next one does not', async () => {
  const t = roam({ day: 9001, hour: 21 }), [text] = t.h.races.offers()
  assert.match(text.text, /The first win of the day pays double/)
  text.sent()
  assert.equal(t.h.races.offers().length, 0, 'one text a slot')
  text.take()
  await t.settle()
  assert.match(t.title, /race/)
  assert.match(t.text, /Double, first win today|first win/i)
  clean(t)
  await t.press('R')
  const { double } = t.h.job.terms
  assert.equal(double, true)
  t.drive()
  assert.equal(t.h.races.tonight().double, false)
})

test('a start line is a place: the frame hangs over it, it is on the small map, and stopping there asks', async () => {
  const t = roam(), { races, car, scene } = t.h, [lat, lon] = course('hillbrow').gates[0], [x, z] = t.h.proj.world(lat, lon)
  await t.settle()
  Object.assign(car, { x: x + 300, z, speed: 12 })
  t.wait(2)
  assert.equal(races.marks()[0].x, x)
  assert.ok(scene.children.some((o) => o.visible && Math.hypot(o.position.x - x, o.position.z - z) < 1), 'the frame is up')
  assert.match(t.calls.say.join(' '), /is the start of Hillbrow Climb/)
  Object.assign(car, { x, z, speed: 0 })
  t.wait(3)
  assert.equal(t.calls.asked.length, 1)
  assert.match(t.calls.asked[0].text, /Hillbrow Climb starts here, 2\.5 km\. You have not raced it yet/)
  t.calls.asked[0].options[0].fn()
  await t.settle()
  assert.equal(t.title, 'Hillbrow Climb')
  await t.press('R')
  assert.equal(races.marks().length, 0, 'during a race the frame is over the next gate')
  t.drive()
  Object.assign(car, { x: x + 3000, z, speed: 12 })
  t.h.closePanel()
  t.wait(2)
  assert.equal(races.marks().length, 0)
})

test('the rows of the job board, and the page in the Papers, name what there is', () => {
  const t = roam(), [{ rows }] = t.h.races.jobs(), text = rows.map((r) => r.textContent).join(' ')
  assert.deepEqual(rows.map((r) => r.dataset.key), ['V', 'C', 'B'])
  assert.doesNotMatch(text, /undefined|NaN|null/)
  assert.equal(t.h.races.papers()[0].tab, 'Races')
})

// ---- the cups ---------------------------------------------------------------------------------------
async function cup(t, id, { season = 1, race = [{}, {}, {}, {}] } = {}) {
  t.h.races.cupday.page(id)
  if (season > 1) await t.press(String(season))
  await t.press('R')
  for (const how of race) {
    await t.press('R') // the round
    clean(t)
    await t.press('R') // the start
    if (how.damage) t.h.car.damage = how.damage
    if (how.out) { t.drive({ until: 700 }); t.h.end(false, how.out) } else t.drive(how)
    t.wait()
    clean(t)
    if (!/^(Round|Out of)/.test(t.title)) break
  }
}

test('a cup from the entry to the trophy: the same four rivals, a table, one prize and a perk', async () => {
  const t = roam(), { cups } = t.h.races, had = t.h.wallet.cash
  t.h.races.cupday.board()
  clean(t)
  assert.match(t.text, /Kasi Cup.*Jozi Nights.*Jacaranda Cup.*N1 Masters.*Cabinet Reshuffle/)
  await t.press('1')
  assert.match(t.title, /Kasi Cup {2}· {2}Season 1/)
  assert.match(t.text, /1st placeR12 000/)
  await t.press('R')
  const field = cups.run('kasi').field.map((r) => r.name)
  assert.equal(field.length, 4)
  assert.equal(t.h.wallet.cash, had, 'the Kasi Cup is free')
  for (let i = 0; i < 3; i++) {
    await t.press('R')
    assert.match(t.title, new RegExp('Kasi Cup {2}· {2}Round ' + (i + 1) + ' of 3'))
    clean(t)
    await t.press('R')
    assert.deepEqual(t.h.job.racers.map((r) => r.rival.name).sort(), [...field].sort(), 'round ' + (i + 1))
    assert.equal(t.h.job.difficulty, 'pro')
    t.drive()
    t.wait()
    clean(t)
  }
  assert.equal(t.title, 'You won the Kasi Cup')
  assert.match(t.text, /The cup is yours/)
  assert.equal(t.calls.pay.filter(([l]) => l === 'Kasi Cup prize').length, 1)
  assert.deepEqual(t.calls.noted.filter(([id]) => id === 'cup-won').length, 1)
  assert.ok(cups.perk('mend'))
  assert.equal(t.h.races.book.recent()[0].event, 'Kasi Cup, round 3')
  // The perk works after every race from now on: a quarter of the damage is gone.
  await ask(t, 'jozi-gold')
  await t.press('R')
  t.h.car.damage = 0.4
  t.drive()
  assert.ok(Math.abs(t.h.car.damage - 0.3) < 1e-9)
})

test('a round that was not finished scores nothing, and the damage comes along to the next', async () => {
  const t = roam()
  await cup(t, 'kasi', { race: [{ out: 'Car wrecked', damage: 0.3 }] })
  assert.match(t.title, /Out of round 1/)
  assert.match(t.text, /No points: you did not finish/)
  const [run] = [t.h.races.cups.run('kasi')]
  assert.equal(run.rounds.length, 1)
  assert.equal(run.damage, 0.3)
  assert.equal(t.h.races.cups.table('kasi').at(-1).you, true)
  await t.press('R')
  assert.match(t.text, /30% damaged/)
  const cash = t.h.wallet.cash
  await t.press('F')
  assert.equal(t.h.car.damage, 0)
  assert.equal(t.h.wallet.cash, cash - 120)
  assert.match(t.title, /Round 2 of 3/, 'still on the panel of the round')
})

test('given up on the grid, a round is still to be raced', async () => {
  const t = roam()
  t.h.races.cupday.page('kasi')
  await t.press('R')
  await t.press('R')
  await t.press('R')
  t.h.end(false, 'Job abandoned')
  assert.equal(t.h.races.cups.run('kasi').rounds.length, 0)
})

test('a cup is taken up again after a new start, with the damage it had', async () => {
  const storage = store(), t = roam({ storage })
  await cup(t, 'kasi', { race: [{ damage: 0.25 }] })
  t.h.car.damage = 0.31
  t.h.races.save()
  const u = roam({ storage })
  assert.equal(u.h.car.damage, 0)
  u.h.races.cupday.page('kasi')
  clean(u)
  assert.equal(u.h.car.damage, 0.31)
  assert.match(u.text, /Pimville.*Next/)
  assert.deepEqual(u.h.races.cups.run('kasi').field, t.h.races.cups.run('kasi').field)
  // It says so by text, once.
  const [first] = roam({ storage, day: 9001 }).h.races.cupday.offers()
  assert.match(first.text, /Round 2 of the Kasi Cup is at Pimville/)
})

test('the wrong car, too little money and a season that is not open keep somebody out', async () => {
  const t = roam({ cash: 900, vehicle: 12 })
  t.h.races.cupday.page('masters')
  assert.ok(t.find('R').disabled)
  assert.ok(t.find('2').disabled && t.find('3').disabled)
  assert.match(t.text, /Win season 1 first/)
  clean(t)
  t.h.races.cupday.page('kasi')
  if (t.find('R').disabled) assert.match(t.text, /Wrong class/)
  t.h.races.cupday.page('nights')
  assert.match(t.find('R').textContent, /You need R1 500/)
})

test('the ministers race after dark, and every one of them has a new job after a round', async () => {
  const t = roam({ hour: 12 })
  t.h.races.cupday.page('cabinet')
  await t.press('R')
  await t.press('R')
  assert.match(t.text, /Against Hon\. \w/)
  await t.press('R')
  assert.equal(t.h.hour, 20)
  const jobs = t.h.job.racers.map((r) => r.rival.crew)
  assert.ok(t.h.job.ministers)
  t.drive()
  t.wait()
  clean(t)
  assert.match(t.text, /The reshuffle: .* is now /)
  await t.press('R')
  await t.press('R')
  assert.notDeepEqual(t.h.job.racers.map((r) => r.rival.crew).sort(), jobs.sort())
})

test('with the police about, a cup says its points in a line and the table waits on the board', async () => {
  const t = roam()
  t.h.races.cupday.page('kasi')
  await t.press('R'); await t.press('R'); await t.press('R')
  t.drive()
  t.h.chase.heat = 3
  t.wait()
  assert.equal(t.box.hidden, true)
  assert.match(t.calls.say.at(-1), /Kasi Cup, round 1: 1\d points/)
  assert.equal(t.h.races.cups.run('kasi').rounds.length, 1)
})
