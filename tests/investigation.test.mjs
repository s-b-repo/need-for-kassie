// investigation.js: KSS building a case quietly. Tails, people asking, and the friend who was turned.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createInvestigation, stageOf, floorOf, STAGES, FRIENDS, POINTS, KEY, TAIL_CARS, GAP } from '../public/investigation.js'
import { cast } from '../public/saga.js'
import { bodies } from '../public/cars3d.js'

const store = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m }
}
const seeded = (s = 7) => () => ((s = (s * 16807) % 2147483647) / 2147483647)
// Run the case for `seconds` with the same context, gathering the news.
const run = (inv, seconds, ctx, step = 0.5) => {
  const news = []
  for (let t = 0; t < seconds; t += step) news.push(...inv.frame(step, ctx))
  return news
}
const types = (news) => news.map((n) => n.type)
// Step until a piece of news of this type comes (or give up), returning everything so far.
const until = (inv, type, ctx, most = 4000, step = 0.5) => {
  const news = []
  for (let t = 0; t < most; t += step) {
    const got = inv.frame(step, ctx)
    news.push(...got)
    if (got.some((n) => n.type === type)) break
  }
  return news
}

test('stages and the docket floor', () => {
  assert.deepEqual(STAGES.map((s) => s.id), ['quiet', 'asking', 'tail', 'friends', 'closing'])
  assert.equal(stageOf(0), 0)
  assert.equal(stageOf(31), 2)
  assert.equal(stageOf(100), 4)
  assert.equal(floorOf(0, 0), 0)
  assert.ok(floorOf(3, 0) >= 30 && floorOf(3, 0) < 55, 'a Wanted docket keeps a tail on him')
  assert.ok(floorOf(5, 5) <= 85, 'the docket alone never serves the warrant')
})

test('a clean driver is left alone', () => {
  const inv = createInvestigation(store(), { random: seeded(1) })
  const news = run(inv, 1800, { docket: 0, cruising: true })
  assert.deepEqual(news, [])
  assert.equal(inv.state.stage, 0)
  assert.equal(inv.inbox.length, 0)
})

test('a Wanted docket brings people asking, then a secret tail, which ends on a chase or when he makes it', () => {
  const inv = createInvestigation(store(), { random: seeded(2) })
  let news = run(inv, 1200, { docket: 3, cruising: true })
  assert.ok(inv.state.stage >= 2, `stage ${inv.state.stage}`)
  assert.ok(news.some((n) => n.type === 'message' && !n.message.weird), 'someone says a man was asking')
  const start = news.find((n) => n.type === 'tail-start')
  assert.ok(start, types(news).join(','))
  assert.ok(TAIL_CARS.includes(start.car.vehicle) && /^#[0-9a-f]{6}$/.test(start.car.paint) && start.car.name)
  assert.deepEqual(start.gap, GAP)
  assert.ok(bodies[start.car.vehicle], 'a body the game can build covert')
  // Make sure a tail is on, then start a chase: it peels off.
  if (!inv.state.tail) news = until(inv, 'tail-start', { docket: 3, cruising: true })
  assert.ok(inv.state.tail)
  assert.deepEqual(types(inv.frame(0.5, { docket: 3, chase: true })), ['tail-end'])
  // Next tail: he makes it. Sbu says so, and no new tail comes for a while.
  until(inv, 'tail-start', { docket: 3, cruising: true })
  assert.ok(inv.state.tail, 'another tail')
  const made = inv.spotted()
  assert.deepEqual(types(made), ['tail-end', 'tail-made'])
  assert.ok(made[1].line)
  assert.ok(!run(inv, 400, { docket: 3, cruising: true }).some((n) => n.type === 'tail-start'), 'burnt for a while')
  // Never a tail in a race or a story drive, and none while parked.
  const quiet = createInvestigation(store(), { random: seeded(3) })
  assert.ok(!run(quiet, 1500, { docket: 3, cruising: true, race: true }).some((n) => n.type === 'tail-start'))
  assert.ok(!run(quiet, 1500, { docket: 3, cruising: false }).some((n) => n.type === 'tail-start'))
})

test('a tail that follows him home burns the hideout and fills the file', () => {
  const inv = createInvestigation(store(), { random: seeded(4) })
  until(inv, 'tail-start', { docket: 3, cruising: true })
  assert.ok(inv.state.tail)
  const before = inv.state.file
  const news = inv.followed({ hideout: 'h7' })
  assert.deepEqual(types(news).filter((t) => t !== 'stage'), ['hideout-burnt', 'tail-end'])
  assert.equal(news[0].hideout, 'h7')
  assert.ok(inv.state.file >= before + POINTS.followed - 0.01)
  assert.deepEqual(inv.followed({ hideout: 'h8' }), [], 'no tail, nothing seen')
})

test('shootings open the case at once, and a full file serves a warrant', () => {
  const inv = createInvestigation(store(), { random: seeded(5) })
  inv.note('shot-person')
  assert.ok(inv.state.stage >= 1)
  inv.note('shot-officer')
  assert.ok(inv.state.stage >= 3, 'friends are questioned after two shootings')
  assert.ok(FRIENDS.includes(inv.state.turned), 'one friend has been turned')
  let news = []
  for (const n of ['shot-officer', 'shot-unit']) news.push(...inv.note(n))
  assert.ok(news.some((n) => n.type === 'warrant'))
  assert.ok(inv.state.file >= 70 && inv.state.file < 100, 'the case goes on')
  inv.note('escaped', { peak: 1 })
  assert.deepEqual(inv.note('nonsense'), [])
})

test('the turned friend texts things that are off; answers matter', () => {
  const s = store()
  let honestSeen = false, confessed = false
  void s
  for (let seed = 10; seed < 40 && !(honestSeen && confessed); seed++) {
    const inv = createInvestigation(store(), { random: seeded(seed) })
    inv.note('shot-person'); inv.note('shot-unit')
    const news = run(inv, 2400, { docket: 5, cruising: false })
    const probes = news.filter((n) => n.type === 'message' && n.message.weird)
    for (const { message } of probes) {
      assert.equal(message.from, inv.state.turned, 'only the turned friend sends the odd ones')
      assert.deepEqual(message.replies.map((r) => r.id), ['honest', 'lie', 'ask'])
    }
    const warnings = news.filter((n) => n.type === 'message' && FRIENDS.includes(n.message.from) && !n.message.weird)
    assert.ok(warnings.every((n) => n.message.from !== inv.state.turned || inv.state.revealed))
    if (probes.length) {
      const [a, b] = probes
      const before = inv.state.file
      inv.reply(a.message.id, 'honest')
      honestSeen ||= inv.state.file > before || inv.state.file >= 70
      assert.deepEqual(inv.reply(a.message.id, 'lie'), [], 'answered once')
      if (b) {
        const back = inv.reply(b.message.id, 'ask')
        assert.equal(back.length >= 1, true)
        if (inv.state.revealed) confessed = true
      }
    }
  }
  assert.ok(honestSeen, 'an honest answer feeds the file')
  assert.ok(confessed, 'calling it out can get a confession')
})

test('no texts in the middle of a chase; saved and restored; a bad save is ignored', () => {
  const s = store()
  const inv = createInvestigation(s, { random: seeded(8) })
  inv.note('shot-person'); inv.note('shot-unit')
  assert.ok(!run(inv, 1500, { docket: 4, chase: true }).some((n) => n.type === 'message'))
  run(inv, 1500, { docket: 4 })
  const box = inv.inbox
  assert.ok(box.length > 0 && inv.unread === box.length)
  inv.read(box[0].id)
  assert.equal(inv.unread, box.length - 1)
  const again = createInvestigation(s, { random: seeded(9) })
  assert.equal(Math.round(again.state.file), Math.round(inv.state.file))
  assert.equal(again.state.turned, inv.state.turned)
  assert.deepEqual(again.inbox.map((m) => m.id), box.map((m) => m.id))
  for (const bad of ['nope', '{"file":"x","turned":"Chrome","inbox":3}', 'null']) {
    const b = store()
    b.setItem(KEY, bad)
    const fresh = createInvestigation(b)
    assert.equal(fresh.state.file, 0)
    assert.equal(fresh.state.turned, null)
  }
})

test('every message comes from the cast, reads clean and names no real brand', () => {
  const inv = createInvestigation(store(), { random: seeded(11) })
  inv.note('shot-person'); inv.note('shot-unit')
  const news = run(inv, 6000, { docket: 5, marked: 4, cruising: true })
  const people = new Set(Object.keys(cast))
  for (const m of inv.inbox) {
    assert.ok(people.has(m.from), m.from)
    assert.ok(!/\b(fuck|shit|kak|poes|naai)\b/i.test(m.text), m.text)
    assert.ok(!/\b(BMW|Toyota|VW|Volkswagen|Mercedes|Vodacom|MTN|WhatsApp|SAPS)\b/.test(m.text), m.text)
  }
  assert.ok(inv.tipoff().line)
  assert.ok(types(news).includes('tail-start'))
})
