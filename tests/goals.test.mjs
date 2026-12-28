// The tasks of the day and of the week (public/goals.js), what is won once and the logbook (public/honours.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { FIRST_DAY, TASKS, WEEKS, GOALS_KEY, A_DAY, APART, FRESH, FRESH_WEEK, STREAKS, ALL, createGoals, draw, drawWeek, rateOf } from '../public/goals.js'
import { TIERS, TIER_PAY, MILESTONES, tierOf, wall, due, summed, logbook, closest, number } from '../public/honours.js'
import { HONOURS } from '../public/banter.js'

const store = (seed = {}) => { const data = new Map(Object.entries(seed)); return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) } }
export const nobody = (more = {}) => ({
  minutes: 0, online: false, taxi: true, loads: true, blue: false, kssClosed: false, level: 0, runs: 0, wins: 0, podiums: 0, golds: 0, coursesWon: 0, courses: 16, trophies: 0, trophiesOf: 15, ladder: 17, climbed: 0, wall: false, duels: 0, dragRobots: 0, strip: 0, stripOf: 8,
  taxiPeople: 0, taxiClean: 0, taxiStep: 0, taxiSteps: 5, kssJobs: 0, kssRank: 0, kssRanks: 5, plates: 0, ledger: 0, platesRank: 0, ledgerRank: 0, crewJobs: 0, networks: 0, crimes: 0, helped: 0, hero: 0, heroRanks: 4,
  boards: 0, boardsOf: 150, boardsLeft: 150, stars: 0, strips: 14, threeStars: 0, takedowns: 0, escapes: 0, gifts: 0, bribes: 0, threads: 0, drift: 0, air: 0, oncoming: 0, crashes: 0, potholes: 0, cameras: 0, convoys: 0, bestHustle: 0, points: 0, peak: 0,
  followers: 0, fame: 0, fames: 4, will: 1, willDone: 0, willOf: 60, fronts: 0, achievements: 0, achievementsOf: 12, zakes: 0, zakesOf: 5, chapters: 0, km: 0, tasks: 0, bestStreak: 0, honours: {}, next: {}, ...more,
})
const veteran = nobody({ minutes: 900, online: true, level: 5, runs: 80, wins: 40, coursesWon: 14, golds: 9, ladder: 9, climbed: 8, duels: 9, crewJobs: 20, hero: 3, stars: 20, taxiStep: 4, boards: 60, boardsLeft: 90 })
const clock = () => { const c = { day: 0, played: 0 }; return { c, how: { day: () => c.day, played: () => c.played, profile: 'sbu' } } }
const on = (c, days = 1) => { c.day += days; c.played += FRESH }
const finish = (goals, i = 0) => { const t = goals.today[i]; return goals.note(t.event, t.of) }

test('there are enough tasks, each with everything the page shows', () => {
  assert.ok(TASKS.length >= 40, TASKS.length + ' tasks')
  const ids = [...TASKS, ...WEEKS].map((t) => t.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const t of [...TASKS, ...WEEKS]) {
    for (const k of ['title', 'text', 'where', 'event']) assert.ok(t[k]?.length > 3 || k === 'event', t.id + ' ' + k)
    assert.ok(t.n > 0 && t.text.length < 60 && t.where.length < 75, t.id)
  }
  for (const t of TASKS) assert.ok(t.pay >= 2000 && t.pay <= 8000, t.id + ' pays ' + t.pay)
  for (const t of WEEKS) assert.ok(t.pay >= 25000 && t.pay <= 60000, t.id + ' pays ' + t.pay)
})

test('every event a task waits for is made somewhere in the game', () => {
  const dir = new URL('../public/', import.meta.url)
  const src = readdirSync(dir).filter((f) => f.endsWith('.js') && !/^(vendor|three)|^(goals|honours)\.js$/.test(f)).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n')
  const made = (name) => ["cue('", "hustleOnly('", "deeds.add('", "add('"].some((c) => src.includes(c + name + "'")) || new RegExp("(cue|add|call|hustleOnly)\\([^\\n]*'" + name + "'").test(src) || src.includes("name: '" + name + "'") || src.includes("'" + name + "': " + parseFloat(name.split('-')[1]) + ',') || src.includes("'" + name + "': " + parseFloat(name.split('-')[1]) + ' }')
  for (const t of [...TASKS, ...WEEKS]) assert.ok(t.event.startsWith('km-') ? src.includes("'" + t.event.slice(3) + "'") : made(t.event), t.id + ' waits for ' + t.event)
})

test('the same day and player give the same three, of three kinds, that he can do', () => {
  for (const [name, s] of [['new', nobody()], ['veteran', veteran], ['kss', { ...veteran, blue: true }], ['no taxi', nobody({ taxi: false, loads: false })]]) for (let d = 0; d < 200; d++) {
    const a = draw(s, 'sbu:' + d), t = a.map((id) => TASKS.find((x) => x.id === id))
    assert.deepEqual(a, draw(s, 'sbu:' + d))
    assert.equal(new Set(a).size, A_DAY, name)
    assert.equal(new Set(t.map((x) => x.kind)).size, A_DAY, name + ' ' + a)
    assert.ok(t.every((x) => x.needs(s)), name + ' ' + a)
    assert.ok(['road', 'drive', 'people'].includes(t[0].kind), 'one easy one')
  }
  assert.notDeepEqual(Array.from({ length: 20 }, (_, d) => draw(veteran, 'a:' + d)), Array.from({ length: 20 }, (_, d) => draw(veteran, 'b:' + d)), 'two players, two lists')
  assert.equal(draw(null, 'x').length, A_DAY, 'also when nothing is known of him')
})

test('nothing comes back within three days, and over a season everything has had its turn', () => {
  for (const s of [nobody(), veteran]) {
    const { c, how } = clock(), goals = createGoals(store(), how), lists = [], seen = new Set()
    for (let d = 0; d < 400; d++) { assert.ok(goals.refresh(s).day, 'day ' + d); lists.push(goals.today.map((t) => t.id)); on(c) }
    lists.forEach((l, d) => { for (const id of l) { seen.add(id); for (let k = 1; k < APART; k++) assert.ok(!lists[d - k]?.includes(id), id + ' on day ' + d) } })
    const can = TASKS.filter((t) => t.needs(s)).map((t) => t.id)
    assert.deepEqual(can.filter((id) => !seen.has(id)), [])
  }
})

test('a task is counted, paid once, and the next open one goes on the screen', () => {
  const { how } = clock(), box = store(), goals = createGoals(box, how)
  goals.refresh(nobody())
  assert.equal(goals.pinned.id, goals.today[0].id)
  const t = goals.today[0]
  if (t.of > 1) { assert.deepEqual(goals.note(t.event, t.of / 2), []); assert.equal(goals.today[0].have, t.of / 2) }
  const [news] = goals.note(t.event, t.of)
  assert.equal(news.task.id, t.id)
  assert.equal(news.pay, t.pay)
  assert.equal(news.streak, 1)
  assert.deepEqual(goals.note(t.event, t.of).filter((n) => !n.week), [], 'once')
  assert.equal(goals.pinned.id, goals.today[1].id)
  finish(goals, 1)
  assert.equal(finish(goals, 2).find((n) => !n.week).all, ALL, 'all three')
  assert.equal(goals.streak, 1, 'three on one day are one day')
  const again = createGoals(box, how)
  assert.ok(!again.refresh(nobody()).day)
  assert.ok(again.today.every((x) => x.done))
  assert.deepEqual(again.note(t.event, 1e6).filter((n) => !n.week), [], 'not after a reload either')
  assert.equal(again.done, goals.done)
})

test('days in a row pay more; one missed day a week is forgiven, a second is not', () => {
  const { c, how } = clock(), goals = createGoals(store(), how)
  const day = (work) => { goals.refresh(veteran); if (work) finish(goals); on(c) }
  for (let i = 0; i < 8; i++) day(true)
  assert.equal(goals.streak, 8)
  assert.equal(goals.rate, 1.5)
  goals.refresh(veteran)
  assert.equal(goals.today[0].pay, Math.round((TASKS.find((t) => t.id === goals.today[0].id).pay * 1.5) / 50) * 50)
  assert.ok(goals.spare)
  day(false)
  goals.refresh(veteran)
  assert.equal(goals.streak, 8, 'forgiven')
  assert.ok(!goals.spare)
  day(true)
  day(false)
  goals.refresh(veteran)
  assert.equal(goals.streak, 0)
  assert.equal(goals.best, 9)
  assert.deepEqual([0, 3, 7, 14, 30, 99].map(rateOf), [1, ...STREAKS.map((s) => s.rate), 2])
})

test('days that were not played cost nothing, and turning the clock brings nothing', () => {
  const { c, how } = clock(), goals = createGoals(store(), how)
  goals.refresh(veteran)
  finish(goals)
  const list = goals.today.map((t) => t.id)
  c.day += 1
  assert.ok(!goals.refresh(veteran).day, 'the T key is no driving')
  c.day += 40
  c.played += FRESH
  assert.ok(goals.refresh(veteran).day)
  assert.notDeepEqual(goals.today.map((t) => t.id), list)
  assert.equal(goals.streak, 1, 'forty days laid low are no forty days missed')
  finish(goals)
  assert.equal(goals.streak, 2)
  // The clock goes back: the list stands, and so does the row of days.
  c.day -= 20
  c.played += FRESH
  assert.ok(!goals.refresh(veteran).day)
  assert.equal(goals.streak, 2)
})

test('played seconds that were lost do not lock the list for hours', () => {
  const { c, how } = clock(), box = store(), goals = createGoals(box, how)
  c.played = 50000
  goals.refresh(veteran)
  c.played = 100
  c.day++
  assert.ok(!goals.refresh(veteran).day)
  c.played += FRESH
  assert.ok(goals.refresh(veteran).day)
})

test('one for the week: it stays seven days, is paid without the row of days, and is another the week after', () => {
  const { c, how } = clock(), goals = createGoals(store(), how)
  goals.refresh(veteran)
  const first = goals.week
  assert.ok(first.left <= 7 && first.left > 0)
  goals.note(first.event, first.of / 2)
  on(c, 3)
  assert.ok(!goals.refresh(veteran).week)
  const news = goals.note(first.event, first.of).find((n) => n.week)
  assert.equal(news.pay, WEEKS.find((w) => w.id === first.id).pay)
  assert.ok(goals.week.done)
  on(c, 7)
  assert.ok(!goals.refresh(veteran).week, 'not after so little driving')
  c.played += FRESH_WEEK
  assert.ok(goals.refresh(veteran).week)
  assert.notEqual(goals.week.id, first.id)
  assert.ok(drawWeek(nobody(), 'x'), 'a new player has one as well')
})

test('one swap a day, for something else he can do', () => {
  const { c, how } = clock(), goals = createGoals(store(), how)
  goals.refresh(veteran)
  const [a, b] = goals.today
  assert.ok(goals.canSwap && goals.swap(a.id, veteran))
  assert.ok(!goals.today.some((t) => t.id === a.id) && goals.today.length === 3)
  assert.ok(!goals.canSwap && !goals.swap(b.id, veteran), 'once')
  on(c)
  goals.refresh(veteran)
  finish(goals)
  assert.ok(!goals.swap(goals.today[0].id, veteran), 'not one that is done')
})

test('a save that makes no sense starts again, and one from another version loses only what is gone', () => {
  for (const bad of ['', '{', 'null', '[]', '7', '{"today":7,"week":"x","before":3,"streak":-4,"paid":{}}', '{"today":{"day":0,"picks":[{"id":"km","have":"x"},{"id":"nope"}]},"streak":1e99,"best":null,"missed":"x","pin":"nope"}']) {
    const { how } = clock(), goals = createGoals(store({ [GOALS_KEY]: bad }), how)
    goals.refresh(nobody())
    assert.equal(goals.today.length, 3, bad)
    assert.ok(goals.week && Number.isFinite(goals.streak) && goals.streak <= 9999)
    assert.ok(goals.today.every((t) => t.have === 0))
  }
  const broken = { getItem() { throw Error('no') }, setItem() { throw Error('full') } }
  const goals = createGoals(broken)
  goals.refresh(nobody())
  finish(goals)
})

test('the list is known to the profile, and the points for the street are few', async () => {
  assert.ok(readFileSync(new URL('../public/accounts.js', import.meta.url), 'utf8').includes("'" + GOALS_KEY + "'"))
  const { createReputation } = await import('../public/reputation.js')
  const street = createReputation(store())
  street.note('goal', {})
  assert.equal(street.score, 2)
  street.note('goal', { week: true })
  assert.equal(street.score, 14)
})

// ---- honours --------------------------------------------------------------------------------------------------------
test('about twenty-five new honours over every part of the game, each in three metals', () => {
  assert.ok(TIERS.length >= 25)
  assert.equal(new Set(TIERS.map((t) => t.id)).size, TIERS.length)
  assert.ok(new Set(TIERS.map((t) => t.group)).size >= 8)
  for (const t of TIERS) {
    assert.ok(t.at[0] < t.at[1] && t.at[1] < t.at[2], t.id)
    assert.ok(t.title && t.text && t.where, t.id)
    assert.equal(typeof t.have(nobody()), 'number', t.id + ' reads a number')
    assert.equal(tierOf(t, nobody()), 0, t.id)
  }
})

test('the nineteen of the street are on the wall with how to do them', () => {
  const w = wall(nobody({ honours: { spinning: 1 }, gifts: 4 }))
  assert.equal(w.street.length, HONOURS.length)
  for (const h of w.street) assert.ok(h.title && h.text && h.hint, h.id)
  assert.ok(w.street.find((h) => h.id === 'spinning').won)
  assert.deepEqual([4, 10], [w.street.find((h) => h.id === 'ubuntu').have, w.street.find((h) => h.id === 'ubuntu').of])
  assert.equal(w.won, 1)
})

test('an old save reaches many at once: one line, one sum, and never again', () => {
  const s = { ...veteran, wins: 30, drift: 60000, km: 1200, boards: 80 }, box = store(), { how } = clock(), goals = createGoals(box, how)
  const list = due(s, goals.paid), one = summed(list)
  assert.ok(list.length > 10)
  assert.equal(one.pay, list.reduce((n, d) => n + d.pay, 0))
  assert.match(one.title, /^\d+ honours/)
  goals.pay(list.map((d) => d.id))
  assert.deepEqual(due(s, createGoals(box, how).paid), [])
  const more = due({ ...s, wins: 100 }, goals.paid)
  assert.deepEqual(more.filter((d) => d.id.startsWith('race-wins')).map((d) => [d.id, d.pay]), [['race-wins:3', TIER_PAY[3]]])
  assert.equal(summed([more[0]]).title, 'Chequered flag')
  assert.equal(number(1234567), '1 234 567')
})

test('the logbook counts only what can still be had, and ends at a hundred', () => {
  assert.equal(logbook(nobody()).share, 0)
  const all = nobody({ chapters: 24, coursesWon: 16, golds: 16, trophies: 15, climbed: 16, strip: 8, stars: 42, boards: 150, taxiStep: 5, platesRank: 5, ledgerRank: 5, kssRank: 5, level: 5, hero: 4, fame: 4, willDone: 60, achievements: 12, zakes: 5, honours: Object.fromEntries(HONOURS.map((h) => [h.id, 1])) })
  assert.equal(logbook(all).share, 1)
  assert.equal(logbook(all).next, null)
  assert.equal(logbook({ ...all, boardsOf: 0, strips: 0, kssRank: 0, kssClosed: true }).share, 1, 'what is not there is not asked for')
  assert.ok(logbook({ ...all, boards: 149 }).share < 1)
  assert.deepEqual(due(all, () => false).filter((d) => d.id.startsWith('log:')).map((d) => d.pay), MILESTONES.map((m) => m.pay))
})

test('three things to do next, of three kinds, in words, for anybody', () => {
  const next = { taxi: { name: 'Regular', have: 54, of: 60 }, name: { name: 'Known at the rank', have: 10, of: 40 }, plates: { crew: 'Ghost Plates', name: 'Spotter', have: 1, of: 2 }, course: 'Hillbrow', hero: { name: 'Good Samaritan', have: 0, of: 3 } }
  const three = closest(nobody({ next }))
  assert.equal(three.length, 3)
  assert.equal(new Set(three.map((x) => x.group)).size, 3)
  assert.equal(three[0].text, 'Carry 6 more people to be Regular')
  for (const s of [nobody(), veteran, { ...veteran, blue: true }]) for (const x of closest(s, 50)) { assert.ok(x.text.length > 8 && !/undefined|NaN|null/.test(x.text + x.where), JSON.stringify(x)); assert.ok(x.have < x.of) }
  assert.ok(!closest({ ...veteran, blue: true, next }, 50).some((x) => x.id === 'plates'), 'not while he drives for the other side')
})

test('the very first list is three things that happen to somebody who just drives off', () => {
  const { how } = clock(), goals = createGoals(store(), how)
  goals.refresh(nobody())
  assert.deepEqual(goals.today.map((t) => t.id), FIRST_DAY)
  for (const id of FIRST_DAY) assert.ok(TASKS.find((t) => t.id === id).needs(nobody()))
  const old = createGoals(store(), clock().how)
  old.refresh({ ...veteran, minutes: 900 })
  assert.notDeepEqual(old.today.map((t) => t.id), FIRST_DAY)
})
