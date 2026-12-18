// Arcade features: drift and speed zones (zones.js, map/zones.json), takedowns and bounty (takedowns.js),
// slow motion (slowmo.js) and the ad boards (boards.js, map/boards.json).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createZones, driftRate, starsFor, START, REWARD as ZONE_REWARD } from '../public/zones.js'
import { createTakedowns, bountyFor, BOUNTY, STREAK } from '../public/takedowns.js'
import { createSlowmo, SCALE, MIN } from '../public/slowmo.js'
import { createBoards, REWARD, MILESTONE, SMASH } from '../public/boards.js'
import { createHustle } from '../public/hustle.js'
import { createReputation } from '../public/reputation.js'
import { BOARD_ADS } from '../public/banter.js'
import { manifest, load } from './tiles.mjs'
import { City } from '../public/roam.js'

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const map = (name) => JSON.parse(readFileSync(new URL('../public/map/' + name, import.meta.url)))
const BANNED = /\b(SAPS|JMPD|Metro Police|MTN|Vodacom|Telkom|Shell|Engen|Sasol|BP|Caltex|Total|Eskom|Outsurance|Santam|Discovery|Daily Sun|Sowetan|Uber|Bolt|KFC|Nando's)\b/

// A straight test zone 300 m long, running north (−z), and a drift zone of the same shape.
const line = (kind, par) => { const path = []; for (let i = 0; i <= 50; i++) path.push(0, -6 * i); return { id: kind, kind, name: kind, area: 'Test', metres: 300, par, path } }
const drive = (zones, { speed, slip = 0, from = -20, to = 320, x = 0, dt = 0.05, wobble = 0 }) => {
  const out = []
  for (let s = from; s <= to; s += speed * dt) out.push(...zones.frame(dt, { x: x + (wobble ? Math.sin(s / 20) * wobble : 0), z: -s, heading: 0, speed, slip }))
  return out
}

test('a speed zone: begins at its start facing its way, scores the average km/h, stars and a best', () => {
  const s = store()
  const zones = createZones({ zones: [line('speed', [100, 135, 170])] }, s)
  // The wrong way round does not begin it.
  assert.deepEqual(zones.frame(0.05, { x: 0, z: 0, heading: Math.PI, speed: 30 }), [])
  let news = drive(zones, { speed: 40 }) // 144 km/h
  assert.equal(news[0].type, 'zone-start')
  const done = news.find((n) => n.type === 'zone-done')
  assert.ok(Math.abs(done.score - 144) <= 2, JSON.stringify(done))
  assert.equal(done.stars, 2)
  assert.equal(done.reward, 2 * ZONE_REWARD)
  assert.equal(done.previous, null)
  // Slower: no new best, no reward.
  news = drive(zones, { speed: 30 })
  const slow = news.find((n) => n.type === 'zone-done')
  assert.equal(slow.best, false)
  assert.equal(slow.reward, 0)
  // Faster: three stars, the one new star pays, and it is remembered.
  news = drive(zones, { speed: 50 })
  const fast = news.find((n) => n.type === 'zone-done')
  assert.equal(fast.stars, 3)
  assert.equal(fast.reward, ZONE_REWARD + 100)
  assert.equal(fast.threeStars, 1)
  assert.equal(createZones({ zones: [line('speed', [100, 135, 170])] }, s).bests.speed.stars, 3)
})

test('a drift zone counts drift points; a hard hit halves them; leaving or turning back abandons it', () => {
  const zones = createZones({ zones: [line('drift', [300, 600, 900])] })
  const news = drive(zones, { speed: 15, slip: 0.4 })
  const done = news.find((n) => n.type === 'zone-done')
  // 340 m at 15 m/s is about 20 s of 115 points a second.
  assert.ok(done.score > 1800 && done.score < 2800, JSON.stringify(done))
  assert.equal(done.stars, 3)
  assert.equal(driftRate(5, 0.6), 0, 'too slow to count')
  assert.equal(driftRate(20, 0.1), 0, 'too straight to count')
  // A hit halves what has been drifted so far.
  drive(zones, { speed: 15, slip: 0.4, to: 150 })
  const before = zones.state.active.score
  const [hit] = zones.event('crash', { strength: 6 })
  assert.equal(hit.lost, Math.round(before / 2))
  // Off the line for more than a moment: abandoned.
  const off = []
  for (let t = 0; t < 2; t += 0.05) off.push(...zones.frame(0.05, { x: 60, z: -160, heading: 0, speed: 15 }))
  assert.equal(off.find((n) => n.type === 'zone-fail')?.reason, 'left')
  assert.equal(zones.state.active, null)
  // Turning back: abandoned.
  drive(zones, { speed: 15, to: 200 })
  const back = []
  for (let s = 200; s > 100; s -= 1) back.push(...zones.frame(0.05, { x: 0, z: -s, heading: Math.PI, speed: 15 }))
  assert.equal(back.find((n) => n.type === 'zone-fail')?.reason, 'back')
  // cancel() ends a run quietly.
  drive(zones, { speed: 15, to: 50 })
  zones.cancel()
  assert.equal(zones.state.active, null)
  assert.equal(starsFor(650, [300, 600, 900]), 2)
})

test('the shipped zones lie on the streets the game draws, start where the car can begin them, and have sane pars', () => {
  const { zones, stamp } = map('zones.json')
  assert.equal(stamp, manifest.stamp, 'rerun tools/zones.mjs after a pack rebuild')
  assert.ok(zones.filter((z) => z.kind === 'drift').length >= 6 && zones.filter((z) => z.kind === 'speed').length >= 6)
  assert.equal(new Set(zones.map((z) => z.id)).size, zones.length)
  for (const z of zones) {
    assert.ok(z.metres > (z.kind === 'drift' ? 600 : 1800) && z.metres < (z.kind === 'drift' ? 1400 : 2800), z.id + ' ' + z.metres)
    assert.ok(z.par[0] < z.par[1] && z.par[1] < z.par[2], z.id)
    if (z.kind === 'speed') assert.ok(z.par[0] >= 80 && z.par[2] <= 200, z.id)
    assert.doesNotMatch(z.name + z.area, BANNED)
    // Every tenth point of the path is on a carriageway of the pack.
    const city = new City()
    const [x0, z0] = z.path
    load(city, Math.floor(x0 / 500), Math.floor(-z0 / 500), 3)
    for (let i = 0; i < z.path.length; i += 20) {
      const x = z.path[i], y = z.path[i + 1]
      if (Math.hypot(x - x0, y - z0) > 1400) continue
      assert.ok(city.offRoad(x, y) < 2, `${z.id}: point ${i / 2} is ${city.offRoad(x, y).toFixed(1)} m off the road`)
    }
    // A car on the start line facing along the zone begins it.
    const one = createZones({ zones: [z] })
    const news = one.frame(0.05, { x: z.path[0], z: z.path[1], heading: Math.atan2(z.path[2] - z.path[0], -(z.path[3] - z.path[1])), speed: 10 })
    assert.equal(news[0]?.type, 'zone-start', z.id)
  }
  assert.ok(START >= 10)
})

test('takedowns: bounty by unit and stars, streaks pay more, an escape banks it and a bust loses it', () => {
  const t = createTakedowns(store())
  assert.deepEqual(t.wrecked({ kind: 'patrol', byPlayer: false, stars: 3 }), [], 'traffic wrecks earn nothing')
  const [a] = t.wrecked({ kind: 'patrol', byPlayer: true, stars: 2 })
  assert.equal(a.bounty, bountyFor('patrol', 2, 1))
  assert.equal(a.bounty, Math.round(BOUNTY.patrol * 1.5))
  t.frame(5)
  const [b] = t.wrecked({ kind: 'rhino', byPlayer: true, stars: 6 })
  assert.equal(b.streak, 2)
  assert.ok(b.big)
  assert.equal(b.bounty, Math.round(BOUNTY.rhino * 2.5 * 1.5))
  t.frame(STREAK + 1)
  assert.equal(t.wrecked({ kind: 'kestrel', byPlayer: true, stars: 3 })[0].streak, 1, 'a streak lapses')
  const held = t.state.held
  const [bank] = t.escaped()
  assert.equal(bank.cash, held)
  assert.equal(bank.count, 3)
  assert.equal(t.state.held, 0)
  t.wrecked({ kind: 'military', byPlayer: true, stars: 8 })
  const [lost] = t.busted()
  assert.equal(lost.type, 'bounty-lost')
  assert.equal(t.state.total, 4)
  assert.equal(t.state.best, held)
  // Hustle and reputation take the news.
  const h = createHustle(store())
  assert.equal(h.event('takedown', { kind: 'military' })[0].kind, 'takedown-big')
  const rep = createReputation(store())
  assert.ok(rep.note('takedown', { kind: 'rhino' }).gained > 0)
})

test('slow motion: needs a filled meter, eases in, drains, and stops when not allowed', () => {
  const s = createSlowmo()
  assert.equal(s.press().reason, 'empty')
  s.feed([{ type: 'add', kind: 'thread', points: 160 }, { type: 'add', kind: 'drift', points: 400 }, { type: 'bank', total: 4000 }])
  assert.ok(s.state.meter >= MIN, String(s.state.meter))
  assert.equal(s.press().on, true)
  let f = s.frame(0.016)
  assert.equal(f.changed, 'on')
  assert.ok(f.scale < 1 && f.scale > SCALE, 'eases, does not jump')
  for (let i = 0; i < 30; i++) f = s.frame(0.016)
  assert.ok(Math.abs(f.scale - SCALE) < 0.01)
  // Not allowed (a race begins): off, and a press is refused.
  f = s.frame(0.016, { allowed: false })
  assert.equal(f.changed, 'off')
  assert.equal(s.press().reason, 'locked')
  // A full meter lasts about five real seconds.
  const full = createSlowmo()
  full.gain(1); full.press()
  let t = 0
  while (full.frame(0.1).on) t += 0.1
  assert.ok(t > 4.5 && t < 5.5, String(t))
  for (let i = 0; i < 30; i++) f = full.frame(0.05)
  assert.equal(f.scale, 1)
})

test('ad boards: smashed once at speed, paid, milestones every tenth, kept per pack', () => {
  const data = { stamp: 'x', boards: Array.from({ length: 12 }, (_, i) => [i * 100, 0, 90, i]) }
  const s = store()
  const boards = createBoards(data, s)
  assert.deepEqual(boards.frame({ x: 0, z: 0, speed: SMASH - 1 }), [], 'too slow just bumps it')
  assert.deepEqual(boards.frame({ x: 0, z: 0, speed: 30, above: 6 }), [], 'a car on a deck overhead passes over it')
  const [first] = boards.frame({ x: 0.5, z: 1, speed: 20 })
  assert.equal(first.reward, REWARD)
  assert.equal(first.ad, BOARD_ADS[0])
  assert.deepEqual(boards.frame({ x: 0, z: 0, speed: 20 }), [], 'news only once')
  let tenth
  for (let i = 1; i < 10; i++) tenth = boards.frame({ x: i * 100, z: 0, speed: 20 })[0]
  assert.ok(tenth.milestone)
  assert.equal(tenth.reward, REWARD + MILESTONE)
  assert.equal(boards.state.next, 10)
  assert.equal(createBoards(data, s).state.found, 10, 'remembered')
  assert.equal(createBoards({ ...data, stamp: 'y' }, s).state.found, 0, 'another set of boards starts afresh')
  assert.equal(boards.near(150, 0, 60).length, 2)
  // Hustle takes the news.
  assert.equal(createHustle(store()).event('board')[0].kind, 'board')
})

test('the shipped boards stand off the carriageway, spread over the cities, with invented ads', () => {
  const { boards, stamp } = map('boards.json')
  assert.equal(stamp, manifest.stamp, 'rerun tools/boards.mjs after a pack rebuild')
  assert.ok(boards.length >= 100, String(boards.length))
  for (const ad of BOARD_ADS) assert.doesNotMatch(ad.brand + ' ' + ad.line, BANNED)
  // A sample: every tenth board is beside a road and not on it.
  for (let i = 0; i < boards.length; i += 10) {
    const [x, z] = boards[i]
    const city = new City()
    load(city, Math.floor(x / 500), Math.floor(-z / 500), 1)
    const off = city.offRoad(x, z)
    assert.ok(off >= 1 && off < 15, `board ${i} is ${off.toFixed(1)} m from the carriageway`)
  }
  // Spread: no two closer than 150 m.
  for (let i = 0; i < boards.length; i++)
    for (let j = i + 1; j < boards.length; j++) assert.ok(Math.hypot(boards[i][0] - boards[j][0], boards[i][1] - boards[j][1]) >= 150, `${i} ${j}`)
})
