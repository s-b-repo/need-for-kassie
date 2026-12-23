// What happens inside the missions: the talk, the replies, the stops, the checkpoints and the side goals.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cast, chapters, choices, missions, resolve } from '../public/saga.js'
import { replies, nature, NATURE, drives, sprints, foes, contacts, jobBeats, actionAt, answerTime, readTime, reason, createDirector, allowed, setState, wording, checkpoint, mark, resume, takeUp, file, collect, kept, GAP } from '../public/missionbeats.js'

const BANNED = /\b(SAPS|JMPD|Hawks|Flying Squad|Metro Police|MTN|Vodacom|Shell|Engen|Sasol|LoJack|Tracker|Netstar|ADT|Fidelity|Chubb|G4S|Eskom|City Power)\b/i
const FAILS = ['time', 'bust', 'boxed', 'wreck']
function check(line, where) {
  assert.ok(Array.isArray(line) && line.length >= 2 && line.length <= 3, where)
  const [who, text, opt] = line
  assert.ok(who === null || cast[who], where + ': ' + who)
  assert.ok(typeof text === 'string' && text.length > 3 && text.length < 200, where + ': ' + text)
  assert.ok(!BANNED.test(text) && !BANNED.test(opt?.strong ?? ''), text)
  if (opt?.if) {
    const [key, value] = opt.if.split(':')
    assert.ok(key === 'tone' ? ['heart', 'fire'].includes(value) : choices[key]?.options.some((o) => o.value === value), where + ': ' + opt.if)
  }
}
function lines(b, where) {
  for (const k of ['open', 'half', 'last', 'late', 'hurt', 'seen', 'clear', 'close', 'police', 'ahead', 'behind', 'passing', 'passed']) for (const l of b[k] ?? []) check(l, where + ' ' + k)
  for (const [i, leg] of (b.legs ?? []).entries()) for (const l of leg) check(l, where + ' leg ' + i)
  for (const s of b.stops ?? []) { assert.ok(s.hold > 0 && s.hold <= 4 && s.doing, where); for (const l of s.lines) check(l, where) }
  for (const [at, ls] of b.at ?? []) { assert.ok(at > 0); for (const l of ls) check(l, where) }
  for (const ls of Object.values(b.stars ?? {})) for (const l of ls) check(l, where)
  for (const [k, l] of Object.entries(b.fail)) { assert.ok(FAILS.includes(k), where + ' ' + k); check(l, where + ' fail') }
}

test('every chapter has a reply for the player and something said while it is played', () => {
  for (const c of chapters) {
    const r = replies[c.id]
    assert.ok(r && r.at > 0 && r.at <= c.intro.length, c.id)
    assert.deepEqual(r.options.map((o) => o.tone).sort(), ['fire', 'heart'], c.id)
    for (const o of r.options) { check(['Sbu', o.say], c.id); assert.ok(o.back.length); for (const l of o.back) check(l, c.id) }
    if (c.foe) assert.ok(foes[c.foe], c.id)
    else if (c.track !== undefined) { assert.ok(sprints[c.id], c.id); lines(sprints[c.id], c.id); assert.ok(sprints[c.id].fail.time); if (c.police) assert.ok(sprints[c.id].fail.bust && sprints[c.id].police, c.id) }
    else for (const flags of [{}, { trust: 'kss', koos: 'spared' }, { trust: 'street', koos: 'left' }]) assert.ok(drives[resolve(c, flags).roam], c.id)
  }
  assert.equal(Object.keys(replies).length, chapters.length)
  assert.ok(NATURE.heart && NATURE.fire)
})

test('every drive fits its mission, with a side goal and a last word for each way to lose it', () => {
  for (const [id, b] of Object.entries(drives)) {
    lines(b, id)
    const m = missions[id]
    if (m) {
      assert.ok((b.legs?.length ?? 0) <= (m.stops?.length ?? 0) && (b.stops?.length ?? 0) <= (m.stops?.length ?? 0), id)
      // Nobody has to stand still with the Copper Kings on the bumper.
      if (m.hunt) assert.ok(!b.stops, id)
      if (m.hunt) assert.ok(b.close && b.fail.boxed, id)
      if (m.heat) assert.ok(b.seen && b.clear && b.fail.bust, id)
      for (const n of Object.keys(b.stars ?? {})) assert.ok(+n < m.heat, id)
    }
    assert.ok(b.fail.time && b.fail.wreck, id)
    assert.ok(b.bonus.label && b.bonus.pay > 0, id)
    assert.equal(kept(b.bonus, { damage: 0, time: 1, limit: 600, knocks: 0 }), true, id)
    assert.equal(kept(b.bonus, { damage: 1, time: 600, limit: 600, knocks: 9 }), false, id)
  }
  for (const id of Object.keys(missions)) assert.ok(drives[id], id)
  assert.equal(actionAt('blackout', 0).hold, 3)
  assert.equal(actionAt('convoy', 0), null)
  assert.equal(actionAt('nothing', 0), null)
})

test('the showdowns: every foe has moves and lines, and gives less time as he weakens', () => {
  for (const [id, f] of Object.entries(foes)) {
    for (const k of ['attack', 'guard', 'open']) assert.ok(f[k].length >= 3, id)
    for (const k of ['start', 'half', 'low', 'hit', 'down', 'fail']) check(f[k], id + ' ' + k)
  }
  for (const c of chapters) if (c.foe) {
    let was = Infinity
    for (let left = c.hits; left > 0; left--) { const t = answerTime(c.hits, left); assert.ok(t <= was && t >= 900); was = t }
  }
})

const still = { time: 0, step: 0, progress: 0, leg: 0, left: 400, damage: 0, heat: 0, seen: false, near: Infinity, quiet: true }
function run(d, s, seconds, each) {
  const said = []
  for (let t = 0; t < seconds; t += 0.1) { s.time += 0.1; each?.(s, t); const l = d.frame(0.1, s); if (l) said.push([s.time, l[1]]) }
  return said
}
test('the director tells the drive in order, waits for voiced lines and never repeats a told line', () => {
  const b = { open: [['Sbu', 'one'], ['Sbu', 'two']], legs: [[['Sbu', 'leg']]], late: [['Sbu', 'late']] }
  const d = createDirector(b), s = { ...still }
  assert.deepEqual(run(d, s, 12).map((x) => x[1]), ['one', 'two'])
  s.leg = 0.5
  assert.deepEqual(run(d, s, 12).map((x) => x[1]), ['leg'])
  s.left = 30
  s.quiet = false
  assert.deepEqual(run(d, s, 10), [], 'somebody with a recording is speaking')
  s.quiet = true
  assert.deepEqual(run(d, s, 1.3), [], 'its subtitle is still up')
  assert.ok(d.held)
  assert.deepEqual(run(d, s, 20).map((x) => x[1]), ['late'])
})
test('answers to knocks do not chatter, and take turns', () => {
  const d = createDirector({ hurt: [['Sbu', 'ow'], ['Sbu', 'ouch']] }), s = { ...still }
  const said = run(d, s, 90, (x, t) => { if (t > 5 && Math.round(t * 10) % 10 === 0) x.damage += 0.03 })
  assert.ok(said.length >= 3 && said.length <= 5, String(said.length))
  assert.deepEqual(said.slice(0, 3).map((x) => x[1]), ['ow', 'ouch', 'ow'])
  for (let i = 1; i < said.length; i++) assert.ok(said[i][0] - said[i - 1][0] > GAP)
  assert.ok(d.knocks > 50)
})
test('heat, hunters and the lead are answered', () => {
  const b = { stars: { 2: [['Sbu', 'two stars']] }, seen: [['Sbu', 'seen']], close: [['Sbu', 'close']], passing: [['Sbu', 'by']] }
  let s = { ...still, heat: 3 }
  assert.deepEqual(run(createDirector(b), s, 10, (x, t) => { if (t > 4) x.heat = 2 }).map((x) => x[1]), ['two stars'])
  s = { ...still, heat: 2 }
  assert.deepEqual(run(createDirector(b), s, 10, (x, t) => { x.seen = t > 8.5 }).map((x) => x[1]), ['seen'])
  s = { ...still }
  assert.deepEqual(run(createDirector(b), s, 10, (x, t) => { x.near = t > 8.5 ? 20 : 300 }).map((x) => x[1]), ['close'])
  s = { ...still, lead: -20 }
  assert.deepEqual(run(createDirector(b), s, 12, (x, t) => { x.lead = t > 9 ? 5 : -20 }).map((x) => x[1]), ['by'])
})
test('taken up at a stop, the talk of the legs already driven is not told again', () => {
  const d = createDirector({ legs: [[['Sbu', 'first']], [['Sbu', 'second']]] }, { step: 1 })
  assert.deepEqual(run(d, { ...still, step: 1, leg: 0.6 }, 10).map((x) => x[1]), ['second'])
})

test('checkpoints: only when asked, once, with a fair share of the clock', () => {
  const p = { mission: 'blackout', step: 1, name: 'Dube', time: 700, x: 1, z: 2, h: 0 }
  mark(p)
  assert.equal(checkpoint('blackout').name, 'Dube')
  assert.equal(checkpoint('repo'), null)
  resume(true)
  const from = takeUp('blackout', 720, 3)
  assert.equal(from.step, 1)
  assert.ok(720 - from.time >= 720 * 0.9 * (2 / 3) - 1e-6)
  assert.ok(checkpoint('blackout'), 'losing again from there still leaves it')
  assert.equal(takeUp('blackout', 720, 3), null, 'a fresh start is from the beginning')
  assert.equal(checkpoint('blackout'), null)
  mark(p)
  resume(true)
  assert.equal(takeUp('repo', 420, 1), null)
})
test('the report of a run is read once, by its own chapter', () => {
  file({ mission: 'repo', won: true })
  assert.equal(collect('tow'), null)
  file({ mission: 'repo', won: true })
  assert.equal(collect('repo').won, true)
  assert.equal(collect('repo'), null)
})
test('choices, the way Sbu talks and the voice rating pick the line', () => {
  setState({ flags: { trust: 'kss' }, tone: 'fire', rating: 'mild' })
  assert.ok(allowed(['Sbu', 'x']) && allowed(['Sbu', 'x', { if: 'trust:kss' }]) && allowed(['Sbu', 'x', { if: 'tone:fire' }]))
  assert.ok(!allowed(['Sbu', 'x', { if: 'trust:street' }]) && !allowed(['Sbu', 'x', { if: 'tone:heart' }]))
  assert.equal(wording(['Sbu', 'x', { strong: 'y' }]), 'x')
  setState({ rating: 'strong' })
  assert.equal(wording(['Sbu', 'x', { strong: 'y' }]), 'y')
  assert.deepEqual([nature({}), nature({ a: 'heart' }), nature({ a: 'heart', b: 'fire' }), nature({ a: 'fire' })], [null, 'heart', null, 'fire'])
  assert.deepEqual(['Pulled over', 'Boxed in by the hit squad', 'Out of time', 'Car wrecked'].map(reason), ['bust', 'boxed', 'time', 'wreck'])
  assert.ok(readTime('Hi.') < readTime('A much longer line, which takes a while to read at speed.'))
})
test('free-roam work has somebody on the phone, and races do not', () => {
  for (const id of ['taxi', 'parts', 'cable', 'mark', 'witness', 'convoy-hit']) {
    const b = jobBeats({ id, kind: 'run' })
    assert.ok(b.open.length === 1 && b.won && b.lost && b.colour, id)
  }
  assert.ok(jobBeats({ id: 'load-coke', kind: 'run', load: {} }))
  assert.equal(jobBeats({ id: 'sprint', kind: 'run', race: true }), null)
  assert.equal(jobBeats({ id: 'dash', kind: 'dash' }), null)
  for (const c of Object.values(contacts)) for (const k of ['open', 'half', 'late', 'hurt', 'won', 'lost']) for (const t of c[k]) assert.ok(t.length < 200 && !BANNED.test(t), t)
})
